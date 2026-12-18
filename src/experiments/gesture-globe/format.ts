// 정보 카드에 보이는 글자 모양 (인구·국교·영토 이름).
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n";
import type { Territory } from "./countries";

const comma = (n: number) => n.toLocaleString("en-US");

/**
 * 인구를 "약 6,840만 명"(ko) / "about 68.4 million"(en) 꼴로.
 * ko: 만 명 이상은 만 단위로 반올림하고 억이 넘으면 억·만으로 나눈다.
 * en: 백만 이상은 유효숫자 세 자리로 million·billion.
 * 둘 다 그 아래는 백 단위로 반올림한다 (ko 는 반올림해서 만이 되면 "약 1만 명", 백이 안 되면 그대로).
 */
export function formatPopulation(n: number, locale: Locale = DEFAULT_LOCALE): string {
  const hundreds = Math.round(n / 100) * 100;
  if (locale === "en") return `about ${populationEn(n, hundreds)}`;
  if (hundreds < 10_000) return `약 ${comma(hundreds === 0 ? Math.round(n) : hundreds)}명`;
  const man = Math.round(n / 10_000);
  const eok = Math.floor(man / 10_000);
  const rest = man % 10_000;
  if (eok === 0) return `약 ${comma(rest)}만 명`;
  return rest === 0 ? `약 ${comma(eok)}억 명` : `약 ${comma(eok)}억 ${comma(rest)}만 명`;
}

function populationEn(n: number, hundreds: number): string {
  if (hundreds < 1_000_000) return comma(hundreds === 0 ? Math.round(n) : hundreds);
  // 유효숫자 세 자리로 먼저 반올림한 뒤 단위를 고른다 (999.6 million → 1 billion)
  const step = 10 ** (Math.floor(Math.log10(n)) - 2);
  const r = Math.round(n / step) * step;
  const [unit, word] = r >= 1e9 ? [1e9, "billion"] : [1e6, "million"];
  const v = (r / unit).toLocaleString("en-US", { maximumSignificantDigits: 3 });
  return `${v} ${word}`;
}

const RELIGION_NONE: Record<Locale, string> = { ko: "국교 없음", en: "None" };

export function religionLabel(r: string | null, locale: Locale = DEFAULT_LOCALE): string {
  return r ?? RELIGION_NONE[locale];
}

/**
 * "그린란드 (덴마크령)" / "Greenland (Denmark)". 귀속이 분쟁 중이거나 남극이면 이름만.
 * ko: "프랑스령 폴리네시아"처럼 이름에 이미 "~령"이 들어 있으면 덧붙이지 않는다.
 * en: 이름에 이미 드러나는 곳은 countries.en.ts 에서 sovereign 을 null 로 둔다.
 */
export function territoryLabel(t: Territory, locale: Locale = DEFAULT_LOCALE): string {
  if (!t.sovereign) return t.name;
  if (locale === "en") return `${t.name} (${t.sovereign})`;
  if (t.name.includes(`${t.sovereign}령`)) return t.name;
  return `${t.name} (${t.sovereign}령)`;
}
