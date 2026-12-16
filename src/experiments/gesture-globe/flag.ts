// 정보 카드의 국기: 이모지로 그린다 (이미지 파일·외부 호출 없음).
// 국기 이모지는 ISO 3166-1 alpha-2 두 글자를 지역 표시 기호(🇦~🇿) 두 개로 바꾼 것이다.

/** countries.ts 의 코드(Natural Earth ADM0_A3) → ISO alpha-2. 코소보는 ISO 에 없지만 이모지가 쓰는 XK */
const ISO2: Readonly<Record<string, string>> = {
  AFG: "AF", AGO: "AO", ALB: "AL", AND: "AD", ARE: "AE", ARG: "AR", ARM: "AM", ATG: "AG", AUS: "AU", AUT: "AT",
  AZE: "AZ", BDI: "BI", BEL: "BE", BEN: "BJ", BFA: "BF", BGD: "BD", BGR: "BG", BHR: "BH", BHS: "BS", BIH: "BA",
  BLR: "BY", BLZ: "BZ", BOL: "BO", BRA: "BR", BRB: "BB", BRN: "BN", BTN: "BT", BWA: "BW", CAF: "CF", CAN: "CA",
  CHE: "CH", CHL: "CL", CHN: "CN", CIV: "CI", CMR: "CM", COD: "CD", COG: "CG", COL: "CO", COM: "KM", CPV: "CV",
  CRI: "CR", CUB: "CU", CYP: "CY", CZE: "CZ", DEU: "DE", DJI: "DJ", DMA: "DM", DNK: "DK", DOM: "DO", DZA: "DZ",
  ECU: "EC", EGY: "EG", ERI: "ER", ESP: "ES", EST: "EE", ETH: "ET", FIN: "FI", FJI: "FJ", FRA: "FR", FSM: "FM",
  GAB: "GA", GBR: "GB", GEO: "GE", GHA: "GH", GIN: "GN", GMB: "GM", GNB: "GW", GNQ: "GQ", GRC: "GR", GRD: "GD",
  GTM: "GT", GUY: "GY", HND: "HN", HRV: "HR", HTI: "HT", HUN: "HU", IDN: "ID", IND: "IN", IRL: "IE", IRN: "IR",
  IRQ: "IQ", ISL: "IS", ISR: "IL", ITA: "IT", JAM: "JM", JOR: "JO", JPN: "JP", KAZ: "KZ", KEN: "KE", KGZ: "KG",
  KHM: "KH", KIR: "KI", KNA: "KN", KOR: "KR", KOS: "XK", KWT: "KW", LAO: "LA", LBN: "LB", LBR: "LR", LBY: "LY",
  LCA: "LC", LIE: "LI", LKA: "LK", LSO: "LS", LTU: "LT", LUX: "LU", LVA: "LV", MAR: "MA", MCO: "MC", MDA: "MD",
  MDG: "MG", MDV: "MV", MEX: "MX", MHL: "MH", MKD: "MK", MLI: "ML", MLT: "MT", MMR: "MM", MNE: "ME", MNG: "MN",
  MOZ: "MZ", MRT: "MR", MUS: "MU", MWI: "MW", MYS: "MY", NAM: "NA", NER: "NE", NGA: "NG", NIC: "NI", NLD: "NL",
  NOR: "NO", NPL: "NP", NRU: "NR", NZL: "NZ", OMN: "OM", PAK: "PK", PAN: "PA", PER: "PE", PHL: "PH", PLW: "PW",
  PNG: "PG", POL: "PL", PRK: "KP", PRT: "PT", PRY: "PY", PSX: "PS", QAT: "QA", ROU: "RO", RUS: "RU", RWA: "RW",
  SAU: "SA", SDN: "SD", SDS: "SS", SEN: "SN", SGP: "SG", SLB: "SB", SLE: "SL", SLV: "SV", SMR: "SM", SOM: "SO",
  SRB: "RS", STP: "ST", SUR: "SR", SVK: "SK", SVN: "SI", SWE: "SE", SWZ: "SZ", SYC: "SC", SYR: "SY", TCD: "TD",
  TGO: "TG", THA: "TH", TJK: "TJ", TKM: "TM", TLS: "TL", TON: "TO", TTO: "TT", TUN: "TN", TUR: "TR", TUV: "TV",
  TWN: "TW", TZA: "TZ", UGA: "UG", UKR: "UA", URY: "UY", USA: "US", UZB: "UZ", VAT: "VA", VCT: "VC", VEN: "VE",
  VNM: "VN", VUT: "VU", WSM: "WS", YEM: "YE", ZAF: "ZA", ZMB: "ZM", ZWE: "ZW",
};

export function iso2Of(code: string): string | undefined {
  return ISO2[code];
}

/** "KOR" → "🇰🇷". 표에 없는 코드면 null */
export function flagEmoji(code: string): string | null {
  const a2 = ISO2[code];
  if (!a2) return null;
  return String.fromCodePoint(...[...a2].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65));
}

let supported: boolean | undefined;

/**
 * 이 브라우저가 국기 이모지를 국기로 그리는지. Windows 의 크롬·엣지는 국기 대신 "KR" 같은 글자를 그린다.
 * 🇰🇷 와, 두 기호 사이를 끊어 국기가 될 수 없게 한 🇰​🇷 를 캔버스에 그려 비교한다. 같게 그려지면 국기 글리프가 없는 것이다.
 */
export function supportsFlagEmoji(): boolean {
  if (supported !== undefined) return supported;
  supported = false;
  try {
    const size = 24;
    const canvas = document.createElement("canvas");
    canvas.width = size * 2;
    canvas.height = size;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return supported;
    ctx.font = `${size - 4}px sans-serif`;
    ctx.textBaseline = "top";
    const draw = (text: string) => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillText(text, 0, 0);
      return ctx.getImageData(0, 0, canvas.width, canvas.height).data.join(",");
    };
    const flag = draw("\u{1F1F0}\u{1F1F7}");
    const split = draw("\u{1F1F0}​\u{1F1F7}");
    supported = flag !== split;
  } catch {
    supported = false;
  }
  return supported;
}
