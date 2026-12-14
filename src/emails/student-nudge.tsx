import { Column, Link, Row, Section, Text } from "@react-email/components";
import { BANNER_VERSION, C, Cta, Eyebrow, Footer, Lead, Pad, Shell, Title } from "./parts";

export type NudgeItem = { key: string; emoji: string; title: string; detail: string; href: string };

export type StudentNudgeProps = {
  appUrl: string;
  firstName: string;
  todos: NudgeItem[];
  /** To-dos beyond the ones shown. */
  moreCount: number;
  clock: NudgeItem[];
  progress: { done: number; total: number };
};

function TaskCard({ item, delay, tone }: { item: NudgeItem; delay: number; tone: "green" | "gold" }) {
  const accent = tone === "gold" ? C.gold : C.green;
  return (
    <Link href={item.href} style={{ textDecoration: "none", display: "block", margin: "0 0 10px" }}>
      <Section
        className={`ig-rise ig-card ig-d${Math.min(delay, 6)}`}
        style={{
          backgroundColor: tone === "gold" ? "#221F12" : C.tile,
          border: `1px solid ${tone === "gold" ? "#4A4220" : C.line}`,
          borderRadius: 18,
          padding: "14px 16px",
        }}
      >
        <Row>
          <Column style={{ width: 48, verticalAlign: "middle" }}>
            <Text
              style={{
                width: 40,
                height: 40,
                lineHeight: "40px",
                textAlign: "center",
                fontSize: 20,
                borderRadius: 12,
                backgroundColor: tone === "gold" ? "#3A3418" : "#0F2A1D",
                margin: 0,
              }}
            >
              {item.emoji}
            </Text>
          </Column>
          <Column style={{ verticalAlign: "middle", paddingLeft: 6 }}>
            <Text style={{ color: C.text, fontSize: 15, lineHeight: "20px", fontWeight: 700, margin: 0 }}>{item.title}</Text>
            <Text style={{ color: C.muted, fontSize: 13, lineHeight: "18px", margin: "2px 0 0" }}>{item.detail}</Text>
          </Column>
          <Column style={{ width: 24, verticalAlign: "middle", textAlign: "right" }}>
            <Text style={{ color: accent, fontSize: 20, fontWeight: 700, margin: 0 }}>›</Text>
          </Column>
        </Row>
      </Section>
    </Link>
  );
}

function Progress({ done, total }: { done: number; total: number }) {
  const pct = total ? Math.max(6, Math.round((done / total) * 100)) : 0;
  return (
    <Section style={{ margin: "0 0 22px" }}>
      <Row>
        <Column>
          <Text style={{ color: C.text, fontSize: 13, fontWeight: 700, margin: "0 0 8px" }}>Your account</Text>
        </Column>
        <Column style={{ textAlign: "right" }}>
          <Text style={{ color: C.green, fontSize: 13, fontWeight: 700, margin: "0 0 8px" }}>
            {done} of {total} done
          </Text>
        </Column>
      </Row>
      <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ borderCollapse: "separate" }}>
        <tbody>
          <tr>
            <td style={{ backgroundColor: "#26262B", borderRadius: 999, height: 10, padding: 0 }}>
              <div className="ig-bar" style={{ width: `${pct}%`, height: 10, borderRadius: 999, backgroundColor: C.green }} />
            </td>
          </tr>
        </tbody>
      </table>
    </Section>
  );
}

/** Friendly "here's what's left" email for students. */
export function StudentNudge({ appUrl, firstName, todos, moreCount, clock, progress }: StudentNudgeProps) {
  const activate = todos.find((t) => t.key === "activate");
  const lead = activate
    ? "You're in! Set your password to unlock your IGNITE app: badges, the leaderboard, tutoring and more."
    : todos.length
      ? `You're almost there. ${todos.length + moreCount === 1 ? "Just one thing" : "Just a few things"} left to stay on track:`
      : "Quick note about your hours at IGNITE:";
  const preview = activate
    ? "Your IGNITE account is ready. Set your password to get started."
    : todos.length
      ? `${todos.map((t) => t.title).slice(0, 2).join(" · ")}`
      : clock[0]?.title ?? "A quick reminder from IGNITE";

  return (
    <Shell preview={preview} hero={`${appUrl}/email/student-hero.gif?v=${BANNER_VERSION}`} heroAlt="IGNITE Academy logo">
      <Pad>
        <Eyebrow>Quick check-in</Eyebrow>
        <Title>Hey {firstName} 👋</Title>
        <Lead>{lead}</Lead>

        {!activate && todos.length > 0 && <Progress {...progress} />}

        {todos.map((t, i) => (
          <TaskCard key={t.key} item={t} delay={i + 1} tone="green" />
        ))}
        {moreCount > 0 && (
          <Text style={{ color: C.muted, fontSize: 13, margin: "2px 0 10px", textAlign: "center" }}>
            + {moreCount} more in the app
          </Text>
        )}

        {clock.length > 0 && (
          <>
            <Eyebrow color={C.gold}>Your hours</Eyebrow>
            {clock.map((t, i) => (
              <TaskCard key={t.key} item={t} delay={todos.length + i + 1} tone="gold" />
            ))}
          </>
        )}

        <Section style={{ height: 14 }} />
        <Cta href={activate ? activate.href : `${appUrl}/home`}>{activate ? "Activate my account" : "Open IGNITE  →"}</Cta>

        <Text style={{ color: C.muted, fontSize: 15, lineHeight: "22px", margin: "26px 0 0", textAlign: "center" }}>
          Keep shining ✨
          <br />
          <span style={{ color: C.text, fontWeight: 700 }}>The IGNITE team</span>
        </Text>
      </Pad>
      <Footer appUrl={appUrl} note="You're getting this because you're part of IGNITE Academy and something in your account needs a quick update." />
    </Shell>
  );
}

export default StudentNudge;
