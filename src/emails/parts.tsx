import type { CSSProperties, ReactNode } from "react";
import { Body, Button, Container, Head, Html, Img, Link, Preview, Section, Text } from "@react-email/components";

/**
 * Shared building blocks for the reminder emails.
 * Layout is inline-styled tables so it holds up in Gmail and Outlook. The <style> block only
 * adds motion (fade-up cards, a shimmering button, a filling progress bar) in clients that
 * support CSS animation, such as Apple Mail and iOS Mail; elsewhere the email looks the same,
 * minus the motion. The GIF banner animates everywhere.
 */
export const C = {
  bg: "#0A0A0B",
  card: "#141416",
  tile: "#1C1C20",
  line: "#2A2A30",
  text: "#F5F5F4",
  muted: "#A1A1AA",
  faint: "#71717A",
  green: "#02BE62",
  gold: "#FDDD5A",
};

/** Bump when public/email/*.gif changes, so inboxes and image proxies fetch the new art. */
export const BANNER_VERSION = 2;

const font = "'Helvetica Neue', Helvetica, Arial, sans-serif";

const motion = `
@keyframes ig-rise { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
@keyframes ig-shimmer { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }
@keyframes ig-grow { from { width: 0; } }
.ig-rise { animation: ig-rise .6s cubic-bezier(.2,.8,.2,1) both; }
.ig-d1 { animation-delay: .08s; } .ig-d2 { animation-delay: .16s; } .ig-d3 { animation-delay: .24s; }
.ig-d4 { animation-delay: .32s; } .ig-d5 { animation-delay: .4s; } .ig-d6 { animation-delay: .48s; }
.ig-btn { background-image: linear-gradient(110deg, #02BE62 40%, #6CF0AE 50%, #02BE62 60%) !important;
  background-size: 200% 100% !important; animation: ig-shimmer 2.8s linear infinite; }
.ig-bar { animation: ig-grow 1.4s cubic-bezier(.2,.8,.2,1) both; }
.ig-card:hover { border-color: #02BE62 !important; }
@media (prefers-reduced-motion: reduce) { .ig-rise, .ig-btn, .ig-bar { animation: none !important; } }
@media (max-width: 540px) { .ig-pad { padding-left: 20px !important; padding-right: 20px !important; } }
`;

export function Shell({ preview, hero, heroAlt, children }: { preview: string; hero: string; heroAlt: string; children: ReactNode }) {
  return (
    <Html lang="en">
      <Head>
        <meta name="color-scheme" content="dark" />
        <meta name="supported-color-schemes" content="dark" />
        <style>{motion}</style>
      </Head>
      <Preview>{preview}</Preview>
      <Body style={{ backgroundColor: C.bg, fontFamily: font, margin: 0, padding: "24px 12px" }}>
        <Container
          style={{
            maxWidth: 520,
            margin: "0 auto",
            backgroundColor: C.card,
            borderRadius: 24,
            overflow: "hidden",
            border: `1px solid ${C.line}`,
          }}
        >
          <Img src={hero} width="520" height="200" alt={heroAlt} style={{ display: "block", width: "100%", height: "auto", border: 0 }} />
          {children}
        </Container>
      </Body>
    </Html>
  );
}

export function Pad({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <Section className="ig-pad" style={{ padding: "0 32px", ...style }}>
      {children}
    </Section>
  );
}

export function Eyebrow({ children, color = C.green }: { children: ReactNode; color?: string }) {
  return (
    <Text style={{ color, fontSize: 12, fontWeight: 700, letterSpacing: 2, textTransform: "uppercase", margin: "28px 0 6px" }}>
      {children}
    </Text>
  );
}

export function Title({ children }: { children: ReactNode }) {
  return <Text style={{ color: C.text, fontSize: 28, lineHeight: "34px", fontWeight: 800, letterSpacing: -0.6, margin: "0 0 8px" }}>{children}</Text>;
}

export function Lead({ children }: { children: ReactNode }) {
  return <Text style={{ color: C.muted, fontSize: 16, lineHeight: "24px", margin: "0 0 20px" }}>{children}</Text>;
}

export function Cta({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Section style={{ textAlign: "center", padding: "8px 0 4px" }}>
      <Button
        href={href}
        className="ig-btn"
        style={{
          backgroundColor: C.green,
          color: C.bg,
          fontWeight: 800,
          fontSize: 16,
          padding: "16px 34px",
          borderRadius: 999,
          display: "inline-block",
        }}
      >
        {children}
      </Button>
    </Section>
  );
}

export function Footer({ appUrl, note }: { appUrl: string; note: string }) {
  return (
    <Section style={{ borderTop: `1px solid ${C.line}`, marginTop: 28 }}>
      <Pad style={{ padding: "18px 32px 26px" }}>
        <Text style={{ color: C.faint, fontSize: 12, lineHeight: "18px", margin: 0 }}>
          {note}
          <br />
          <Link href={appUrl} style={{ color: C.faint, textDecoration: "underline" }}>
            IGNITE Academy
          </Link>{" "}
          · a Community Matters 2 program
        </Text>
      </Pad>
    </Section>
  );
}
