export async function readAll(entity: any, query: any = {}, sort = 'id'): Promise<any[]> {
 const result: any[] = []; const seen = new Set<string>(); let cursor: string | undefined;
 for (;;) {
  const page = await entity.filter(query, {limit: 200, sort, ...(cursor ? {cursor} : {})});
  if (!page || !Array.isArray(page.items)) throw new Error('Incomplete data page');
  result.push(...page.items);
  if (!page.has_more) return result;
  if (!page.next_cursor || seen.has(page.next_cursor)) throw new Error('Incomplete pagination');
  cursor = page.next_cursor; seen.add(cursor!);
 }
}
