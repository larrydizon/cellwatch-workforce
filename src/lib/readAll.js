/** @param {any} entity @param {Record<string, any>} query @param {string} sort @returns {Promise<any[]>} */
export async function readAll(entity, query = {}, sort = 'id') {
 const result = []; const seen = new Set(); let cursor;
 for (;;) {
  const page = await entity.filter(query, {limit: 200, sort, ...(cursor ? {cursor} : {})});
  if (!page || !Array.isArray(page.items)) throw new Error('Incomplete data page');
  result.push(...page.items);
  if (!page.has_more) return result;
  if (!page.next_cursor || seen.has(page.next_cursor)) throw new Error('Incomplete pagination');
  cursor = page.next_cursor; seen.add(cursor);
 }
}
