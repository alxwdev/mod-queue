import { buildSchema, getIntrospectionQuery, parse, validate, type ValidationRule } from 'graphql';
import { aliasLimitRule, depthLimitRule } from './query-limits';

// A post has an author, and an author has posts: a cycle, like content → author → history.
const schema = buildSchema(`
  type Query { post(id: ID!): Post }
  type Post { id: ID! title: String author: Author! }
  type Author { id: ID! posts: [Post!]! }
`);

function errorsOf(query: string, rule: ValidationRule): string[] {
  return validate(schema, parse(query), [rule]).map((error) => error.message);
}

describe('depthLimitRule', () => {
  it('accepts a query as deep as the limit', () => {
    expect(errorsOf('{ post(id: "1") { author { posts { id } } } }', depthLimitRule(4))).toEqual(
      [],
    );
  });

  it('rejects a query one level deeper than the limit', () => {
    const query = '{ post(id: "1") { author { posts { author { id } } } } }';

    expect(errorsOf(query, depthLimitRule(4))).toEqual([
      'The query is 5 levels deep; the limit is 4.',
    ]);
  });

  it('counts the fields of a fragment at the depth of its spread', () => {
    const query = `
      { post(id: "1") { ...PostAuthor } }
      fragment PostAuthor on Post { author { posts { author { id } } } }
    `;

    expect(errorsOf(query, depthLimitRule(4))).toEqual([
      'The query is 5 levels deep; the limit is 4.',
    ]);
  });

  it('counts the fields of an inline fragment', () => {
    const query = '{ post(id: "1") { ... on Post { author { posts { author { id } } } } } }';

    expect(errorsOf(query, depthLimitRule(4))).toEqual([
      'The query is 5 levels deep; the limit is 4.',
    ]);
  });

  // Apollo Sandbox and the Apollo devtools send this query; introspection reads no data.
  it('does not count introspection fields', () => {
    expect(errorsOf(getIntrospectionQuery(), depthLimitRule(4))).toEqual([]);
    expect(
      errorsOf(
        '{ __type(name: "Post") { fields { type { ofType { name } } } } }',
        depthLimitRule(1),
      ),
    ).toEqual([]);
  });

  it('stops at a fragment cycle', () => {
    const query = `
      { post(id: "1") { ...Cycle } }
      fragment Cycle on Post { author { posts { ...Cycle } } }
    `;

    expect(errorsOf(query, depthLimitRule(4))).toEqual([]);
  });

  // A walk per spread doubles with each link of such a chain: on 2026-12-13, 20 links took 1.2 s,
  // and 26 links, a query of less than 1 KB, would take more than a minute.
  it('walks each fragment once, also when every fragment of a chain spreads the next one twice', () => {
    const links = 22;
    const chain = Array.from(
      { length: links },
      (_, index) => `fragment F${index} on Query { ...F${index + 1} ...F${index + 1} }`,
    );
    const query = [
      '{ ...F0 }',
      ...chain,
      `fragment F${links} on Query { post(id: "1") { author { id } } }`,
    ].join('\n');

    const start = performance.now();
    const errors = errorsOf(query, depthLimitRule(2));

    // One walk per fragment takes well under 1 ms here; one walk per spread takes seconds.
    expect(performance.now() - start).toBeLessThan(1000);
    expect(errors).toEqual(['The query is 3 levels deep; the limit is 2.']);
  });
});

describe('aliasLimitRule', () => {
  it('accepts as many aliases as the limit', () => {
    const query = '{ first: post(id: "1") { id } second: post(id: "2") { id } }';

    expect(errorsOf(query, aliasLimitRule(2))).toEqual([]);
  });

  it('rejects one alias more than the limit, also inside a field and a fragment', () => {
    const query = `
      { first: post(id: "1") { name: title } ...More }
      fragment More on Query { second: post(id: "2") { id } }
    `;

    expect(errorsOf(query, aliasLimitRule(2))).toEqual([
      'The query has 3 aliases; the limit is 2.',
    ]);
  });
});
