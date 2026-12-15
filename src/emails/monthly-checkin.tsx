import { Column, Link, Row, Section, Text } from "@react-email/components";
import { BANNER_VERSION, C, Cta, Eyebrow, Footer, Lead, Pad, Shell, Title } from "./parts";

export type MonthlyItemState = "done" | "pending" | "missing" | "failed";
export type MonthlyItem = { key: string; emoji: string; label: string; hint: string; state: MonthlyItemState; href: string };

export type MonthlyCheckinEmailProps = {
  appUrl: string;
  firstName: string;
  /** "November" */
  monthName: string;
  /** "November 2026 check-in" */
  periodLabel: string;
  /** "Was due Mon, Dec 7" / "Due Mon, Jan 4" */
  due: string;
  overdue: boolean;
  /** Attendance, report card, GPA (and counselor when it's missing). */
  items: MonthlyItem[];
  /** The next few due dates, first one = this check-in. */
  calendar: { month: string; due: string }[];
};

const STATE = {
  done: { icon: "✓", bg: C.green, fg: C.bg, tag: "Done" },
  pending: { icon: "⏳", bg: C.gold, fg: C.bg, tag: "In review" },
  missing: { icon: "○", bg: "#2A2A30", fg: C.muted, tag: "To do" },
  failed: { icon: "!", bg: "#F05252", fg: "#fff", tag: "Needs help" },
} as const;

function ItemRow({ item, i }: { item: MonthlyItem; i: number }) {
  const s = STATE[item.state];
  return (
    <Link href={item.href} style={{ textDecoration: "none", display: "block" }}>
      <Section className={`ig-rise ig-d${Math.min(i + 1, 6)}`} style={{ padding: "10px 8px", borderRadius: 14 }}>
        <Row>
          <Column style={{ width: 44, verticalAlign: "middle" }}>
            <Text
              style={{
                width: 30,
                height: 30,
                lineHeight: "30px",
                textAlign: "center",
                borderRadius: 999,
                backgroundColor: s.bg,
                color: s.fg,
                fontSize: 14,
                fontWeight: 800,
                margin: 0,
              }}
            >
              {s.icon}
            </Text>
          </Column>
          <Column style={{ verticalAlign: "middle" }}>
            <Text style={{ color: C.text, fontSize: 15, lineHeight: "20px", fontWeight: 700, margin: 0 }}>
              {item.emoji} {item.label}
            </Text>
            <Text style={{ color: C.muted, fontSize: 13, lineHeight: "18px", margin: "2px 0 0" }}>{item.hint}</Text>
          </Column>
          <Column style={{ width: 70, verticalAlign: "middle", textAlign: "right" }}>
            <Text style={{ color: item.state === "missing" ? C.gold : C.muted, fontSize: 11, fontWeight: 800, letterSpacing: 0.5, textTransform: "uppercase", margin: 0 }}>
              {s.tag} ›
            </Text>
          </Column>
        </Row>
      </Section>
    </Link>
  );
}

function StepRow({ n, title, body }: { n: number; title: string; body: string }) {
  return (
    <Row style={{ margin: "0 0 12px" }}>
      <Column style={{ width: 40, verticalAlign: "top" }}>
        <Text
          style={{ width: 28, height: 28, lineHeight: "28px", textAlign: "center", borderRadius: 999, backgroundColor: C.green, color: C.bg, fontSize: 14, fontWeight: 800, margin: 0 }}
        >
          {n}
        </Text>
      </Column>
      <Column style={{ verticalAlign: "top" }}>
        <Text style={{ color: C.text, fontSize: 15, lineHeight: "20px", fontWeight: 700, margin: "3px 0 0" }}>{title}</Text>
        <Text style={{ color: C.muted, fontSize: 13, lineHeight: "19px", margin: "2px 0 0" }}>{body}</Text>
      </Column>
    </Row>
  );
}

/** Personal "your monthly school check-in" email, with the IGNITE AI launch announcement. */
export function MonthlyCheckinEmail({ appUrl, firstName, monthName, periodLabel, due, overdue, items, calendar }: MonthlyCheckinEmailProps) {
  const todo = items.filter((i) => i.state === "missing" || i.state === "failed").length;
  const preview = overdue
    ? `Your ${monthName} school check-in is due — attendance, report card & GPA. Plus: meet IGNITE AI ✨`
    : `Your ${monthName} school check-in: ${due.toLowerCase()}. Plus: meet IGNITE AI ✨`;

  return (
    <Shell preview={preview} hero={`${appUrl}/email/student-hero.gif?v=${BANNER_VERSION}`} heroAlt="IGNITE Academy">
      <Pad>
        <Eyebrow color={overdue ? C.gold : C.green}>{overdue ? "Action needed" : "Monthly check-in"}</Eyebrow>
        <Title>Hey {firstName} 👋</Title>
        <Lead>
          Good news: <b style={{ color: C.text }}>no more weekly check-ins!</b> Now it&apos;s just <b style={{ color: C.text }}>one upload a month</b> —
          your attendance, report card and GPA, all in one place.
          {todo > 0 ? ` You have ${todo === 1 ? "1 thing" : `${todo} things`} left to stay in good standing:` : ""}
        </Lead>

        {/* The same block students see on their IGNITE status card */}
        <Section
          style={{
            backgroundColor: overdue ? "#221F12" : C.tile,
            border: `1px solid ${overdue ? "#5A4E1E" : C.line}`,
            borderRadius: 20,
            padding: "6px 8px 8px",
          }}
        >
          <Row style={{ padding: "8px 8px 4px" }}>
            <Column>
              <Text style={{ color: C.text, fontSize: 15, fontWeight: 800, margin: 0 }}>📅 {periodLabel}</Text>
              <Text style={{ color: overdue ? C.gold : C.muted, fontSize: 13, fontWeight: 700, margin: "2px 0 0" }}>{due}</Text>
            </Column>
            <Column style={{ width: 150, textAlign: "right", verticalAlign: "top" }}>
              <Text
                style={{
                  display: "inline-block",
                  backgroundColor: C.card,
                  color: C.muted,
                  fontSize: 10,
                  fontWeight: 800,
                  letterSpacing: 1,
                  textTransform: "uppercase",
                  borderRadius: 999,
                  padding: "4px 10px",
                  margin: 0,
                  whiteSpace: "nowrap",
                }}
              >
                ↻ Resets monthly
              </Text>
            </Column>
          </Row>
          {items.map((item, i) => (
            <ItemRow key={item.key} item={item} i={i} />
          ))}
        </Section>

        <Section style={{ height: 18 }} />
        <Cta href={`${appUrl}/school?add=monthly`}>{todo ? `Start my ${monthName} check-in  →` : "Open my check-in  →"}</Cta>

        {/* How it works */}
        <Eyebrow>How it works · 2 minutes</Eyebrow>
        <StepRow n={1} title="Attendance & tardies" body="In Infinite Campus, open Attendance and screenshot the whole month. Up to 3 pictures." />
        <StepRow n={2} title="Report card / grades" body="Screenshot your grades for every class. Up to 6 pictures, so no class gets cut off." />
        <StepRow n={3} title="GPA" body="Screenshot your GPA. If your school doesn't show one, just tick the box." />

        {/* Due dates */}
        <Eyebrow>Due dates · first Monday of every month</Eyebrow>
        <Section>
          <Row>
            {calendar.map((c, i) => (
              <Column key={c.month} style={{ width: `${100 / calendar.length}%`, padding: "0 3px", verticalAlign: "top" }}>
                <Section
                  style={{
                    backgroundColor: i === 0 ? (overdue ? "#3A3418" : "#0F2A1D") : C.tile,
                    border: `1px solid ${i === 0 ? (overdue ? C.gold : C.green) : C.line}`,
                    borderRadius: 14,
                    padding: "10px 4px",
                    textAlign: "center",
                  }}
                >
                  <Text style={{ color: C.muted, fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, margin: 0 }}>{c.month}</Text>
                  <Text style={{ color: i === 0 ? (overdue ? C.gold : C.green) : C.text, fontSize: 14, fontWeight: 800, margin: "4px 0 0" }}>{c.due}</Text>
                  {i === 0 && (
                    <Text style={{ color: overdue ? C.gold : C.green, fontSize: 10, fontWeight: 800, margin: "3px 0 0" }}>{overdue ? "DUE NOW" : "NEXT"}</Text>
                  )}
                </Section>
              </Column>
            ))}
          </Row>
        </Section>
        <Text style={{ color: C.faint, fontSize: 12, lineHeight: "18px", margin: "10px 0 0", textAlign: "center" }}>
          Each check-in covers the month before. Approved check-ins earn Scholar of the Month points ⭐
        </Text>

        {/* IGNITE AI launch */}
        <Section style={{ height: 26 }} />
        <Section
          className="ig-rise ig-d6"
          style={{
            background: "linear-gradient(135deg, #1B1336 0%, #102A20 100%)",
            backgroundColor: "#16142A",
            border: "1px solid #3B2F6B",
            borderRadius: 22,
            padding: "22px 22px 20px",
          }}
        >
          <Text
            style={{
              display: "inline-block",
              backgroundColor: C.gold,
              color: C.bg,
              fontSize: 11,
              fontWeight: 800,
              letterSpacing: 1.5,
              textTransform: "uppercase",
              borderRadius: 999,
              padding: "4px 12px",
              margin: "0 0 12px",
            }}
          >
            ✨ New · Just launched
          </Text>
          <Text style={{ color: C.text, fontSize: 24, lineHeight: "30px", fontWeight: 800, letterSpacing: -0.4, margin: "0 0 6px" }}>Meet IGNITE AI 🤖</Text>
          <Text style={{ color: "#C9C3E6", fontSize: 15, lineHeight: "22px", margin: "0 0 14px" }}>
            Your 24/7 IGNITE helper. Stuck on the check-in? Not sure what&apos;s due? Just ask — it knows your checklist and how everything in the
            app works.
          </Text>
          {["“What do I still need to do?”", "“When is my next check-in due?”", "“How do I screenshot my attendance?”", "“How do I earn more points?”"].map((q) => (
            <Text
              key={q}
              style={{
                backgroundColor: "rgba(255,255,255,0.06)",
                border: "1px solid rgba(255,255,255,0.1)",
                color: C.text,
                fontSize: 14,
                borderRadius: 12,
                padding: "8px 12px",
                margin: "0 0 6px",
              }}
            >
              💬 {q}
            </Text>
          ))}
          <Section style={{ textAlign: "center", padding: "12px 0 0" }}>
            <Link
              href={`${appUrl}/ask`}
              style={{
                display: "inline-block",
                backgroundColor: "#A78BFA",
                color: C.bg,
                fontSize: 16,
                fontWeight: 800,
                borderRadius: 999,
                padding: "14px 30px",
                textDecoration: "none",
              }}
            >
              Ask IGNITE AI  →
            </Link>
          </Section>
        </Section>

        <Text style={{ color: C.muted, fontSize: 15, lineHeight: "22px", margin: "26px 0 0", textAlign: "center" }}>
          Questions? Ask IGNITE AI anytime, or talk to us at IGNITE.
          <br />
          <span style={{ color: C.text, fontWeight: 700 }}>— Miss C & the IGNITE team</span>
        </Text>
      </Pad>
      <Footer appUrl={appUrl} note="You're getting this because you're an IGNITE Academy student and your monthly school check-in needs attention." />
    </Shell>
  );
}

export default MonthlyCheckinEmail;
