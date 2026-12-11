import { Body, Button, Container, Head, Hr, Html, Preview, Section, Text } from "@react-email/components";

export interface NoticeEmailProps {
  /** Small line above the heading: the store the email is about. */
  eyebrow: string;
  heading: string;
  paragraphs: string[];
  buttonLabel: string;
  buttonUrl: string;
  /** Optional closing line under the button, before the plain-text link. */
  footnote?: string;
  preview: string;
  /** For an email to a customer: the signed link that stops this store's emails to them. */
  unsubscribeUrl?: string;
}

const FONT_FAMILY = "Helvetica, Arial, sans-serif";

// A short, single-purpose email: a heading, a few sentences and one action. Used for the
// Imagyn Certified status notices to merchants, and the review confirmation and question-answered
// emails sent to customers.
// Same monochrome, React-Email-primitives-only style as ReviewHeldEmail.tsx.
export function NoticeEmail({ eyebrow, heading, paragraphs, buttonLabel, buttonUrl, footnote, preview, unsubscribeUrl }: NoticeEmailProps) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{preview}</Preview>
      <Body style={{ margin: 0, padding: 0, backgroundColor: "#ffffff", fontFamily: FONT_FAMILY }}>
        <Container style={{ maxWidth: "480px", padding: "56px 24px" }}>
          <Section style={{ paddingBottom: "24px" }}>
            <Text style={{ margin: 0, fontSize: "13px", color: "#6b6b6b" }}>{eyebrow}</Text>
          </Section>

          <Section style={{ paddingBottom: "16px" }}>
            <Text style={{ margin: 0, fontSize: "24px", lineHeight: "1.35", fontWeight: 600, color: "#111111" }}>
              {heading}
            </Text>
          </Section>

          {paragraphs.map((paragraph, index) => (
            <Section key={index} style={{ paddingBottom: "12px" }}>
              <Text style={{ margin: 0, fontSize: "15px", lineHeight: "1.6", color: "#4a4a4a" }}>{paragraph}</Text>
            </Section>
          ))}

          <Section style={{ paddingTop: "20px", paddingBottom: "32px" }}>
            <Button
              href={buttonUrl}
              style={{
                backgroundColor: "#111111",
                color: "#ffffff",
                textDecoration: "none",
                fontSize: "15px",
                fontWeight: 600,
                padding: "14px 28px",
                borderRadius: "8px",
              }}
            >
              {buttonLabel}
            </Button>
          </Section>

          <Hr style={{ borderColor: "#eeeeee", margin: 0 }} />

          <Section style={{ paddingTop: "20px" }}>
            {footnote ? (
              <Text style={{ margin: "0 0 12px", fontSize: "12px", lineHeight: "1.6", color: "#6b6b6b" }}>{footnote}</Text>
            ) : null}
            <Text style={{ margin: 0, fontSize: "12px", lineHeight: "1.6", color: "#6b6b6b" }}>
              If the button doesn&apos;t work, copy this link into your browser:
              <br />
              <a href={buttonUrl} style={{ color: "#6b6b6b" }}>
                {buttonUrl}
              </a>
            </Text>
            {unsubscribeUrl ? (
              <Text style={{ margin: "12px 0 0", fontSize: "12px", lineHeight: "1.6", color: "#6b6b6b" }}>
                <a href={unsubscribeUrl} style={{ color: "#6b6b6b" }}>
                  Unsubscribe
                </a>{" "}
                from emails from {eyebrow}.
              </Text>
            ) : null}
          </Section>
        </Container>
      </Body>
    </Html>
  );
}
