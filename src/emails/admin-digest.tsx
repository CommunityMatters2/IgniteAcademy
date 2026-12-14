import { Column, Link, Row, Section, Text } from "@react-email/components";
import { BANNER_VERSION, C, Cta, Eyebrow, Footer, Lead, Pad, Shell, Title } from "./parts";

export type DigestItem = { key: string; emoji: string; label: string; count: number; href: string };

export type AdminDigestProps = { appUrl: string; firstName: string; items: DigestItem[] };

function Tile({ item, delay }: { item: DigestItem; delay: number }) {
  const urgent = item.key === "reports" || item.key === "help";
  return (
    <Link href={item.href} style={{ textDecoration: "none", display: "block" }}>
      <Section
        className={`ig-rise ig-card ig-d${Math.min(delay, 6)}`}
        style={{ backgroundColor: C.tile, border: `1px solid ${C.line}`, borderRadius: 18, padding: "16px 16px 14px" }}
      >
        <Text style={{ fontSize: 20, lineHeight: "20px", margin: 0 }}>{item.emoji}</Text>
        <Text style={{ color: urgent ? C.gold : C.green, fontSize: 34, lineHeight: "38px", fontWeight: 800, letterSpacing: -1, margin: "10px 0 2px" }}>
          {item.count}
        </Text>
        <Text style={{ color: C.muted, fontSize: 13, lineHeight: "18px", margin: 0 }}>{item.label} ›</Text>
      </Section>
    </Link>
  );
}

/** "Here's what's waiting for you" digest for admins. Only non-zero items are passed in. */
export function AdminDigest({ appUrl, firstName, items }: AdminDigestProps) {
  const total = items.reduce((a, i) => a + i.count, 0);
  const rows: DigestItem[][] = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));

  return (
    <Shell preview={items.map((i) => `${i.count} ${i.label.toLowerCase()}`).join(" · ")} hero={`${appUrl}/email/admin-hero.gif?v=${BANNER_VERSION}`} heroAlt="IGNITE Academy logo">
      <Pad>
        <Eyebrow>Staff digest</Eyebrow>
        <Title>
          Hi {firstName}, {total} {total === 1 ? "thing is" : "things are"} waiting
        </Title>
        <Lead>Here&apos;s what needs a look. Tap any card to jump straight to it.</Lead>
        {rows.map((pair, r) => (
          <Row key={r} style={{ marginBottom: 10 }}>
            {pair.map((item, c) => (
              <Column key={item.key} style={{ width: "50%", verticalAlign: "top", paddingLeft: c ? 5 : 0, paddingRight: c ? 0 : 5 }}>
                <Tile item={item} delay={r * 2 + c + 1} />
              </Column>
            ))}
            {pair.length === 1 && <Column style={{ width: "50%" }} />}
          </Row>
        ))}
        <Section style={{ height: 12 }} />
        <Cta href={`${appUrl}/admin`}>Open the dashboard  →</Cta>
      </Pad>
      <Footer appUrl={appUrl} note="You're getting this because you're an IGNITE Academy admin." />
    </Shell>
  );
}

export default AdminDigest;
