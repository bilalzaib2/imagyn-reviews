import { Button } from "../../components/ui/Button";

import styles from "./styles.module.css";

// Rendered instead of a public sign-in page when one is loaded inside the Shopify Admin iframe
// without Shopify context (framedRequest.server.ts). The merchant is already signed in to
// Shopify; the page that was working is the previous entry in this frame's own history, so
// going back is the one recovery that needs neither the store's name (the browser only exposes
// the admin's origin to this frame) nor a new sign-in.
export function FramedRecoveryPage() {
  return (
    <div className={styles.page}>
      <div className={styles.hero} style={{ gridTemplateColumns: "minmax(0, 1fr)", justifyItems: "center" }}>
        <div className={styles.left}>
          <img className={styles.logo} src="/assets/imagyn-app-logo.svg?v=2" alt="Imagyn Reviews" />

          <div className={styles.copy}>
            <h1 className={styles.heading}>This page didn’t load correctly</h1>
            <p className={styles.description}>You’re still signed in. Go back to continue where you were.</p>
          </div>

          <div className={styles.loginCard}>
            <div className={styles.form}>
              <Button type="button" variant="primary" fullWidth onClick={() => window.history.back()}>
                Go back to Imagyn Reviews
              </Button>
              <p className={styles.hint}>
                If that doesn’t work, open Imagyn Reviews again from Apps in your Shopify admin.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
