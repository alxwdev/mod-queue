import { buildSchema, getIntrospectionQuery, parse, validate, type ValidationRule } from 'graphql';
import { aliasLimitRule, depthLimitRule, perParentQueryLimitRule } from './query-limits';

// A post has an author, and an author has posts: a cycle, like content → author → history.
const schema = buildSchema(`
  type Query { post(id: ID!): Post posts(first: Int = 10): [Post!]! }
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

describe('perParentQueryLimitRule', () => {
  // `Post.author` stands for a field without a DataLoader: one SQL query for each post.
  function limit(maxQueries: number): ValidationRule {
    return perParentQueryLimitRule(maxQueries, {
      perParentFields: new Set(['Post.author']),
      listSizes: new Map([
        ['Query.posts', 100],
        ['Author.posts', 20],
      ]),
    });
  }

  it('counts one query for each parent of a field without a loader', () => {
    const query = '{ posts(first: 3) { author { id } } }';

    expect(errorsOf(query, limit(3))).toEqual([]);
    expect(errorsOf(query, limit(2))).toEqual([
      'The query could run 3 database queries; the limit is 2.',
    ]);
  });

  it('takes the default of `first` when the query leaves it out', () => {
    expect(errorsOf('{ posts { author { id } } }', limit(9))).toEqual([
      'The query could run 10 database queries; the limit is 9.',
    ]);
  });

  // The limit is checked before the variables are known.
  it('takes the largest size of a list when `first` is a variable', () => {
    const query = 'query Posts($first: Int!) { posts(first: $first) { author { id } } }';

    expect(errorsOf(query, limit(99))).toEqual([
      'The query could run 100 database queries; the limit is 99.',
    ]);
  });

  it('takes the largest size of a list when `first` asks for more', () => {
    expect(errorsOf('{ posts(first: 1000) { author { id } } }', limit(99))).toEqual([
      'The query could run 100 database queries; the limit is 99.',
    ]);
  });

  it('multiplies the sizes of nested lists', () => {
    // 2 authors, and 2 × 20 authors of their posts.
    const query = '{ posts(first: 2) { author { posts { author { id } } } } }';

    expect(errorsOf(query, limit(41))).toEqual([
      'The query could run 42 database queries; the limit is 41.',
    ]);
  });

  it('counts each alias, fragment and inline fragment at its place', () => {
    const query = `
      {
        a: posts(first: 2) { ...PostAuthor }
        b: posts(first: 2) { ... on Post { author { id } } }
      }
      fragment PostAuthor on Post { author { id } }
    `;

    expect(errorsOf(query, limit(3))).toEqual([
      'The query could run 4 database queries; the limit is 3.',
    ]);
  });

  it('does not count introspection fields', () => {
    expect(errorsOf(getIntrospectionQuery(), limit(0))).toEqual([]);
  });

  it('stops at a fragment cycle', () => {
    const query = `
      { post(id: "1") { ...Cycle } }
      fragment Cycle on Post { author { posts { ...Cycle } } }
    `;

    expect(errorsOf(query, limit(1))).toEqual([]);
  });

  it('walks each fragment once, also when every fragment of a chain spreads the next one twice', () => {
    const links = 30;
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
    const errors = errorsOf(query, limit(20));

    expect(performance.now() - start).toBeLessThan(1000);
    expect(errors).toEqual(['The query could run 1073741824 database queries; the limit is 20.']);
  });
});
