// 정보 카드에 보이는 글자 모양 (인구·국교·영토 이름).
import type { Territory } from "./countries";

const comma = (n: number) => n.toLocaleString("en-US");

/**
 * 인구를 "약 6,840만 명" 꼴로. 만 명 이상은 만 단위로 반올림하고 억이 넘으면 억·만으로 나눈다.
 * 만 명 아래는 백 단위로 반올림한다 (반올림해서 만이 되면 "약 1만 명").
 */
export function formatPopulation(n: number): string {
  const hundreds = Math.round(n / 100) * 100;
  if (hundreds < 10_000) return `약 ${comma(hundreds === 0 ? Math.round(n) : hundreds)}명`;
  const man = Math.round(n / 10_000);
  const eok = Math.floor(man / 10_000);
  const rest = man % 10_000;
  if (eok === 0) return `약 ${comma(rest)}만 명`;
  return rest === 0 ? `약 ${comma(eok)}억 명` : `약 ${comma(eok)}억 ${comma(rest)}만 명`;
}

export function religionLabel(r: string | null): string {
  return r ?? "국교 없음";
}

/**
 * "그린란드 (덴마크령)". 귀속이 분쟁 중이거나 남극이면 이름만.
 * "프랑스령 폴리네시아"처럼 이름에 이미 "~령"이 들어 있으면 덧붙이지 않는다.
 */
export function territoryLabel(t: Territory): string {
  if (!t.sovereign || t.name.includes(`${t.sovereign}령`)) return t.name;
  return `${t.name} (${t.sovereign}령)`;
}
