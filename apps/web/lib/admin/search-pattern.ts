export function searchPattern(term: string): string {
  const escaped = term.replace(/[\\%_]/g, "\\$&");
  // Quote the entire pattern for PostgREST's logical-filter grammar.
  return '"' + ('%' + escaped + '%').replace(/[\\"]/g, "\\$&") + '"';
}
