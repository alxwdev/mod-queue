import {
  type FieldNode,
  type GraphQLCompositeType,
  GraphQLError,
  type GraphQLField,
  getNamedType,
  isCompositeType,
  isUnionType,
  Kind,
  type NamedTypeNode,
  type SelectionSetNode,
  type ValidationContext,
  type ValidationRule,
} from 'graphql';

/** Rejects an operation whose fields nest deeper than maxDepth; introspection fields do not count. */
export function depthLimitRule(maxDepth: number): ValidationRule {
  return (context) => {
    // Each fragment is walked once per document. A walk per spread doubles with each link of a
    // chain of fragments that spread the next one twice: a small query could hold the server.
    const fragmentDepths = new Map<string, number>();
    return {
      OperationDefinition(node) {
        const depth = selectionDepth(context, node.selectionSet, fragmentDepths, new Set());
        if (depth > maxDepth) {
          context.reportError(
            new GraphQLError(`The query is ${depth} levels deep; the limit is ${maxDepth}.`, {
              nodes: [node],
            }),
          );
        }
      },
    };
  };
}

function selectionDepth(
  context: ValidationContext,
  selectionSet: SelectionSetNode,
  fragmentDepths: Map<string, number>,
  visitedFragments: ReadonlySet<string>,
): number {
  let max = 0;
  for (const selection of selectionSet.selections) {
    if (selection.kind === Kind.FIELD) {
      // Introspection (Apollo Sandbox, the Apollo devtools) nests deeply but reads no data.
      if (selection.name.value.startsWith('__')) continue;
      const inner = selection.selectionSet
        ? selectionDepth(context, selection.selectionSet, fragmentDepths, visitedFragments)
        : 0;
      max = Math.max(max, 1 + inner);
    } else if (selection.kind === Kind.INLINE_FRAGMENT) {
      max = Math.max(
        max,
        selectionDepth(context, selection.selectionSet, fragmentDepths, visitedFragments),
      );
    } else {
      const name = selection.name.value;
      let depth = fragmentDepths.get(name);
      // NoFragmentCyclesRule reports a cycle; this walk only must not loop forever. A depth stored
      // while a cycle was cut can be too small, but the cycle fails the validation anyway.
      const fragment =
        depth !== undefined || visitedFragments.has(name) ? undefined : context.getFragment(name);
      if (fragment) {
        const visited = new Set([...visitedFragments, name]);
        depth = selectionDepth(context, fragment.selectionSet, fragmentDepths, visited);
        fragmentDepths.set(name, depth);
      }
      max = Math.max(max, depth ?? 0);
    }
  }
  return max;
}

export interface PerParentQueryLimits {
  /** `Type.field` of each field whose resolver runs one SQL query for each parent: no DataLoader. */
  perParentFields: ReadonlySet<string>;
  /** `Type.field` → the most items of a list or connection; its `first` argument can ask for fewer. */
  listSizes: ReadonlyMap<string, number>;
}

/**
 * Rejects an operation whose fields without a DataLoader could run more than maxQueries SQL
 * queries: each runs once for each item of the lists above it.
 */
export function perParentQueryLimitRule(
  maxQueries: number,
  limits: PerParentQueryLimits,
): ValidationRule {
  return (context) => {
    // The count of a fragment is per object, so each fragment is walked once per document.
    const fragmentQueries = new Map<string, number>();
    return {
      OperationDefinition(node) {
        const rootType = context.getSchema().getRootType(node.operation);
        if (!rootType) return;
        const walk: QueryWalk = { context, limits, fragmentQueries };
        const queries = queriesPerObject(walk, node.selectionSet, rootType, new Set());
        if (queries > maxQueries) {
          context.reportError(
            new GraphQLError(
              `The query could run ${queries} database queries; the limit is ${maxQueries}.`,
              { nodes: [node] },
            ),
          );
        }
      },
    };
  };
}

interface QueryWalk {
  context: ValidationContext;
  limits: PerParentQueryLimits;
  fragmentQueries: Map<string, number>;
}

/** The SQL queries of the per-parent fields in selectionSet for one object of parentType. */
function queriesPerObject(
  walk: QueryWalk,
  selectionSet: SelectionSetNode,
  parentType: GraphQLCompositeType,
  visitedFragments: ReadonlySet<string>,
): number {
  let queries = 0;
  for (const selection of selectionSet.selections) {
    if (selection.kind === Kind.FIELD) {
      // An unknown field (FieldsOnCorrectTypeRule reports it) and introspection read no data.
      const field = isUnionType(parentType)
        ? undefined
        : parentType.getFields()[selection.name.value];
      if (!field) continue;
      const key = `${parentType.name}.${field.name}`;
      const own = walk.limits.perParentFields.has(key) ? 1 : 0;
      const fieldType = getNamedType(field.type);
      const inner =
        selection.selectionSet && isCompositeType(fieldType)
          ? queriesPerObject(walk, selection.selectionSet, fieldType, visitedFragments)
          : 0;
      queries += own + listSize(walk.limits, key, selection, field) * inner;
    } else if (selection.kind === Kind.INLINE_FRAGMENT) {
      queries += queriesPerObject(
        walk,
        selection.selectionSet,
        typeConditionOf(walk.context, selection.typeCondition) ?? parentType,
        visitedFragments,
      );
    } else {
      const name = selection.name.value;
      let fragmentQueries = walk.fragmentQueries.get(name);
      // A cycle fails the validation anyway (NoFragmentCyclesRule); the walk only must end.
      const fragment =
        fragmentQueries !== undefined || visitedFragments.has(name)
          ? undefined
          : walk.context.getFragment(name);
      const type = fragment && typeConditionOf(walk.context, fragment.typeCondition);
      if (fragment && type) {
        const visited = new Set([...visitedFragments, name]);
        fragmentQueries = queriesPerObject(walk, fragment.selectionSet, type, visited);
        walk.fragmentQueries.set(name, fragmentQueries);
      }
      queries += fragmentQueries ?? 0;
    }
  }
  return queries;
}

function typeConditionOf(
  context: ValidationContext,
  typeCondition: NamedTypeNode | undefined,
): GraphQLCompositeType | undefined {
  const type = typeCondition && context.getSchema().getType(typeCondition.name.value);
  return isCompositeType(type) ? type : undefined;
}

/** The most items that `field` returns: its `first` (a number or the default) up to its size. */
function listSize(
  limits: PerParentQueryLimits,
  key: string,
  selection: FieldNode,
  field: GraphQLField<unknown, unknown>,
): number {
  const size = limits.listSizes.get(key);
  if (size === undefined) return 1;
  const argument = selection.arguments?.find((arg) => arg.name.value === 'first');
  // A variable is not known yet when the document is validated: the list can be full.
  if (argument) {
    return argument.value.kind === Kind.INT ? Math.min(Number(argument.value.value), size) : size;
  }
  const defaultValue = field.args.find((arg) => arg.name === 'first')?.defaultValue;
  return typeof defaultValue === 'number' ? Math.min(defaultValue, size) : size;
}

/** Rejects a document with more than maxAliases aliased fields, which repeat the work of a field. */
export function aliasLimitRule(maxAliases: number): ValidationRule {
  return (context) => {
    let count = 0;
    return {
      Field(node) {
        if (node.alias) count++;
      },
      Document: {
        leave() {
          if (count > maxAliases) {
            context.reportError(
              new GraphQLError(`The query has ${count} aliases; the limit is ${maxAliases}.`),
            );
          }
        },
      },
    };
  };
}
