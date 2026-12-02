import type { HeadersFunction, LinksFunction, MetaFunction } from "@remix-run/node";

import { LandingFooter, LandingHeader, useReveal } from "../components/landing";
import { CHECKED_ON, CHOOSE_MANNON, CHOOSE_RIVAL, COMPARE_ROWS, INSTALL_URL, RIVAL_NAME, RIVAL_URL } from "../lib/compare-qs";
import { APP_STORE_URL } from "../lib/app-store";
import landingStyles from "../styles/landing.css?url";
import pricingStyles from "../styles/landing-pricing.css?url";

/** Public comparison page: Mannon vs QS Request a Quote (facts in lib/compare-qs). */

export const links: LinksFunction = () => [
  { rel: "stylesheet", href: landingStyles },
  { rel: "stylesheet", href: pricingStyles },
];

export const meta: MetaFunction = () => [
  { title: `Mannon vs ${RIVAL_NAME}: an honest comparison` },
  {
    name: "description",
    content: `Mannon and ${RIVAL_NAME} side by side: price for unlimited quotes, quote to draft order, trials, reorder and what each does better. Checked ${CHECKED_ON}.`,
  },
];

export const headers: HeadersFunction = () => ({ "Cache-Control": "public, max-age=3600" });

export default function CompareQs() {
  useReveal();
  return (
    <>
      <LandingHeader cta={{ to: INSTALL_URL, label: "Install Mannon" }} />

      <section className="pr-hero">
        <div className="l-wrap">
          <span className="l-pill rv">Comparison · checked {CHECKED_ON}</span>
          <h1 className="l-h1 rv d1">Mannon vs {RIVAL_NAME}</h1>
          <p className="l-lead rv d2">
            Both put a Request a Quote button on your Shopify store. QS is the established choice with 720 reviews;
            Mannon is new, costs less for unlimited quotes, and turns every accepted quote into a Shopify draft order
            on any plan. Every fact below comes from the two App Store listings.
          </p>
        </div>
      </section>

      <section className="l-section tight" aria-labelledby="facts-h">
        <div className="l-wrap">
          <h2 className="l-h2" id="facts-h" style={{ textAlign: "center", marginBottom: 20 }}>
            Side by side
          </h2>
          <div className="pr-tw">
            <table className="pr-cmp">
              <thead>
                <tr>
                  <th scope="col">What merchants check</th>
                  <th scope="col">Mannon</th>
                  <th scope="col">{RIVAL_NAME}</th>
                </tr>
              </thead>
              <tbody>
                {COMPARE_ROWS.map((r) => (
                  <tr key={r.label}>
                    <th scope="row">{r.label}</th>
                    <td>{r.mannon}</td>
                    <td>{r.rival}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="l-section tight" aria-labelledby="choose-h">
        <div className="l-wrap">
          <h2 className="l-h2" id="choose-h" style={{ textAlign: "center", marginBottom: 20 }}>
            Which one should you choose?
          </h2>
          <div style={{ maxWidth: 720, margin: "0 auto", fontSize: 17, lineHeight: 1.6 }}>
            <h3>Choose {RIVAL_NAME} if</h3>
            <ul>
              {CHOOSE_RIVAL.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
            <h3>Choose Mannon if</h3>
            <ul>
              {CHOOSE_MANNON.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
            <p style={{ marginTop: 24 }}>
              <a className="l-btn" href={INSTALL_URL}>Install Mannon free</a>
            </p>
            <p>
              <small>
                Sources: <a href={APP_STORE_URL}>Mannon listing</a> and <a href={RIVAL_URL}>{RIVAL_NAME} listing</a>,
                read {CHECKED_ON}. Prices are monthly, in USD, before tax.
              </small>
            </p>
          </div>
        </div>
      </section>

      <LandingFooter />
    </>
  );
}
