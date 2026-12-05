import { useState } from 'react';
import type { Doc } from '../App';
import { encodeShare, SHARE_MAX } from '../engine/share';
import type { Analysis } from '../engine/types';

/** "Share link": the whole report, compressed into the URL fragment. No server, no account. */
export function Share({ doc, analysis }: { doc: Doc; analysis: Analysis }) {
  const [state, setState] = useState<{ url?: string; size: number; tooBig?: boolean; copied?: boolean } | null>(null);
  const make = async () => {
    const r = await encodeShare({ name: doc.name, sample: doc.sample, real: doc.real, template: doc.template }, doc.text, analysis);
    if (r.tooBig) return setState({ size: r.size, tooBig: true });
    const url = location.origin + location.pathname + r.fragment;
    let copied = false;
    try {
      await navigator.clipboard.writeText(url);
      copied = true;
    } catch {
      /* clipboard blocked: the link is still shown for manual copy */
    }
    setState({ url, size: r.size, copied });
  };
  return (
    <>
      <button className="btn ghost" onClick={() => (state ? setState(null) : void make())} aria-expanded={Boolean(state)} data-testid="share">
        Share link
      </button>
      {state && (
        <div className="share-pop" role="dialog" aria-label="Share this report" data-testid="share-panel">
          {state.tooBig ? (
            <p data-testid="share-too-big">
              <b>Too large to share as a link.</b> This report needs {Math.round(state.size / 1000)} kB of link; the limit is {SHARE_MAX / 1000} kB because many chat and e-mail apps cut long links. Download the .docx or .html instead.
            </p>
          ) : (
            <>
              <p>
                <b>{state.copied ? 'Link copied.' : 'Copy this link.'}</b> Anyone who opens it sees this report, <b>including the full contract text</b>. Share it only with people allowed to read the contract.
              </p>
              <input className="share-url mono" readOnly value={state.url} onFocus={(e) => e.currentTarget.select()} aria-label="Shareable report link" data-testid="share-url" />
              <p className="hint">
                Everything is inside the link after the “#”. Browsers do not send that part to any server, so ClauseRadar never receives the contract; it does stay in the browser history of whoever opens it. Size: {(state.size / 1000).toFixed(1)} kB of {SHARE_MAX / 1000} kB.
              </p>
            </>
          )}
          <button className="btn ghost" onClick={() => setState(null)}>
            Close
          </button>
        </div>
      )}
    </>
  );
}
