export async function loadShippingOptions(db) {
  try {
    const { results = [] } = await db.prepare("SELECT * FROM shipping_options ORDER BY country_code,option_code").all();
    return results;
  } catch (error) {
    if (/no such table: (?:main\.)?shipping_options/i.test(String(error?.message))) return [];
    throw error;
  }
}
