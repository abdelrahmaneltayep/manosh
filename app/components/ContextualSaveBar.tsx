import { useEffect } from "react";
import { SaveBar, useAppBridge } from "@shopify/app-bridge-react";

/**
 * Shopify's contextual save bar (App Bridge) for a form with unsaved changes:
 * it appears when `dirty` is true and offers Save and Discard, like every
 * settings page in the Shopify admin. One component so every form behaves
 * the same.
 */
export function ContextualSaveBar({
  id,
  dirty,
  saving,
  onSave,
  onDiscard,
}: {
  id: string;
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
  onDiscard: () => void;
}) {
  const shopify = useAppBridge();
  useEffect(() => {
    if (dirty) shopify.saveBar.show(id);
    else shopify.saveBar.hide(id);
  }, [dirty, id, shopify]);
  useEffect(() => () => void shopify.saveBar.hide(id), [id, shopify]);
  return (
    <SaveBar id={id}>
      <button variant="primary" onClick={onSave} disabled={saving}>
        Save
      </button>
      <button onClick={onDiscard} disabled={saving}>
        Discard
      </button>
    </SaveBar>
  );
}
