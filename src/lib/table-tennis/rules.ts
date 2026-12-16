import { defineText } from "../i18n";
import type { PhysEvent } from "./physics";

export type Player = "player" | "opp";
export type PointReason = "net" | "out" | "double" | "missed" | "no-own-bounce" | "volley";

/** 실점한 쪽 기준 문구. 상대가 실점했으면 HUD 가 "상대 " 를 앞에 붙인다. */
export const REASON_LABEL = defineText<Record<PointReason, string>>({
  ko: {
    net: "네트",
    out: "아웃",
    double: "두 번 튐",
    missed: "못 받음",
    "no-own-bounce": "내 쪽에 안 튐",
    volley: "튀기 전에 침",
  },
  en: {
    net: "Net",
    out: "Out",
    double: "Double bounce",
    missed: "Missed",
    "no-own-bounce": "Missed own side",
    volley: "Volley",
  },
});

export type Verdict = { kind: "point"; winner: Player; loser: Player; reason: PointReason } | { kind: "let" };

export const other = (p: Player): Player => (p === "player" ? "opp" : "player");

/**
 * 한 점의 판정. 서브 단계(서버 쪽 1번 → 네트 넘어 리시버 쪽 1번)와
 * 랠리 단계(친 쪽 반대편에 1번)를 거쳐, 받는 쪽이 칠 차례가 되면 waitHit.
 */
export class Referee {
  private stage: "serve" | "flight" | "waitHit" | "done" = "done";
  /** 마지막으로 친 쪽 (서브면 서버) */
  private hitter: Player = "player";
  private ownBounces = 0;
  private netTouched = false;

  startServe(server: Player): void {
    this.stage = "serve";
    this.hitter = server;
    this.ownBounces = 0;
    this.netTouched = false;
  }

  private lose(loser: Player, reason: PointReason): Verdict {
    this.stage = "done";
    return { kind: "point", winner: other(loser), loser, reason };
  }

  onHit(by: Player): Verdict | null {
    if (this.stage === "done") return null;
    const receiver = other(this.hitter);
    if (by !== receiver) return null;
    if (this.stage !== "waitHit") return this.lose(receiver, "volley");
    this.stage = "flight";
    this.hitter = by;
    this.netTouched = false;
    return null;
  }

  onPhys(e: PhysEvent): Verdict | null {
    switch (this.stage) {
      case "done":
        return null;
      case "serve":
        return this.onServe(e);
      case "flight":
        return this.onFlight(e);
      case "waitHit":
        return this.onWaitHit(e);
    }
  }

  private onServe(e: PhysEvent): Verdict | null {
    const server = this.hitter;
    if (e.type === "net") {
      if (!e.cord) return this.lose(server, "net");
      this.netTouched = true;
      return null;
    }
    if (e.type === "table") {
      if (e.side === server) {
        if (this.ownBounces === 0) {
          this.ownBounces = 1;
          return null;
        }
        return this.lose(server, this.netTouched ? "net" : "double");
      }
      if (this.ownBounces === 0) return this.lose(server, "no-own-bounce");
      if (this.netTouched) {
        this.stage = "done";
        return { kind: "let" };
      }
      this.stage = "waitHit";
      return null;
    }
    // 바닥·끝선: 상대 쪽에 떨어지지 않음
    if (this.ownBounces === 0) return this.lose(server, "no-own-bounce");
    return this.lose(server, this.netTouched ? "net" : "out");
  }

  private onFlight(e: PhysEvent): Verdict | null {
    const hitter = this.hitter;
    if (e.type === "net") {
      if (!e.cord) return this.lose(hitter, "net");
      this.netTouched = true;
      return null;
    }
    if (e.type === "table" && e.side !== hitter) {
      this.stage = "waitHit";
      return null;
    }
    // 자기 쪽 바운드·바닥·끝선
    return this.lose(hitter, this.netTouched && e.type === "table" ? "net" : "out");
  }

  private onWaitHit(e: PhysEvent): Verdict | null {
    const receiver = other(this.hitter);
    if (e.type === "net") return null;
    if (e.type === "table" && e.side === receiver) return this.lose(receiver, "double");
    return this.lose(receiver, "missed");
  }
}

/** 11점, 10:10 이후 2점 차. 서브는 합계 2점마다 교대, 둘 다 10 이상이면 매 점. */
export class MatchScore {
  points: Record<Player, number> = { player: 0, opp: 0 };
  constructor(private readonly firstServer: Player = "player") {}

  add(winner: Player): void {
    this.points[winner] += 1;
  }

  server(): Player {
    const { player, opp } = this.points;
    const total = player + opp;
    const turns = player >= 10 && opp >= 10 ? total - 10 : Math.floor(total / 2);
    return turns % 2 === 0 ? this.firstServer : other(this.firstServer);
  }

  over(): Player | null {
    const { player, opp } = this.points;
    if (Math.max(player, opp) < 11 || Math.abs(player - opp) < 2) return null;
    return player > opp ? "player" : "opp";
  }
}
