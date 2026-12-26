// Transit estimates in business days, excluding processing, from the supplied zone sheet.
// Zone 5 uses the DHL estimate; the Royal Mail alternative is not used.
export const TRACKED_TRANSIT_RANGES = [[3,4],[4,8],[4,8],[4,8],[8,14],[8,14],[5,10],[8,14],[8,14],[8,21]];
const codesByZone = [
  ["DE"],
  ["AT","BE","FR","GR","LU","MC","NL","PT","ES"],
  ["BG","HR","CY","CZ","EE","HU","LT","MT","PL","RO","SK","SI"],
  ["DK","FI","IE","IT","SE"],
  ["IS","NO","CH"],
  ["GB"],
  ["US"],
  ["AL","AD","AM","BA","BR","IC","CN","FO","GE","GI","GL","GG","HK","JE","KV","LI","MY","MX","MD","ME","MK","RU","SM","SA","RS","SG","ZA","KR","TW","TH","TR","AE","VA"],
  ["AU","CA","IL","JP","NZ"],
  ["DZ","AS","AO","AI","AG","AR","AW","AZ","BS","BH","BD","BB","BZ","BJ","BM","BT","BO","XB","BW","BN","BF","BI","KH","CM","CV","KY","CF","TD","CL","CO","KM","CG","CD","CK","CR","CI","XC","DJ","DM","DO","EC","EG","SV","ER","SZ","ET","FK","FJ","GF","GA","GM","GH","GD","GP","GU","GT","GN","GW","GQ","GY","HT","HN","IN","ID","JM","JO","KZ","KE","KI","KW","KG","LA","LB","LS","LR","MO","MG","MW","MV","ML","MP","MH","MQ","MR","MU","YT","FM","MN","MS","MA","MZ","MM","NA","NR","NP","XN","NC","NI","NE","NG","NU","KP","OM","PK","PW","PA","PG","PY","PE","PH","QA","RE","RW","SH","WS","ST","SN","SC","SL","SB","SO","XS","LK","XY","XE","KN","LC","XM","VC","SD","SR","SY","PF","TJ","TZ","TL","TG","TO","TT","TN","TM","TC","TV","UG","UA","UY","UZ","VU","VE","VN","VG","VI","YE","ZM"]
];
export const TRACKED_TRANSIT_BY_CODE = Object.fromEntries(
  codesByZone.flatMap((codes,zone)=>codes.map(code=>[code,TRACKED_TRANSIT_RANGES[zone]]))
);
