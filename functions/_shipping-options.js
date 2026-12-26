// Older installations can continue using their single country rate until 0006 is applied.
export async function loadShippingOptions(db, countryCode = null) {
  try {
    const query = countryCode
      ? db.prepare("SELECT * FROM shipping_options WHERE country_code=? ORDER BY option_code").bind(countryCode)
      : db.prepare("SELECT * FROM shipping_options ORDER BY country_code,option_code");
    const { results = [] } = await query.all();
    return results;
  } catch (error) {
    if (/no such table: (?:main\.)?shipping_options/i.test(String(error?.message))) return [];
    throw error;
  }
}
