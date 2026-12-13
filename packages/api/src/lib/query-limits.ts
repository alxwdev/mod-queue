import {
  GraphQLError,
  Kind,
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
