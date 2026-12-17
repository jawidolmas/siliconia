import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { editFor } from "./indent";

/** A plain textarea with line numbers. Tab indents; press Escape, then Tab, to move to the next control. */
export function CodeEditor({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const area = useRef<HTMLTextAreaElement>(null);
  const gutter = useRef<HTMLPreElement>(null);
  const leave = useRef(false);
  const [select, setSelect] = useState<[number, number] | null>(null);

  // The caret is placed after React has written the new text.
  useLayoutEffect(() => {
    if (select) { area.current?.setSelectionRange(...select); setSelect(null); }
  }, [select]);

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Escape") { leave.current = true; return; }
    if (e.key === "Shift") return;
    const skip = leave.current;
    leave.current = false;
    if (skip || e.ctrlKey || e.metaKey || e.altKey || e.nativeEvent.isComposing || (e.key !== "Tab" && e.key !== "Enter")) return;
    e.preventDefault();
    const t = e.currentTarget;
    const edit = editFor(t.value, t.selectionStart, t.selectionEnd, e.key === "Enter" ? "Enter" : e.shiftKey ? "Outdent" : "Tab");
    if (!edit) return;
    onChange(t.value.slice(0, edit.from) + edit.insert + t.value.slice(edit.to));
    setSelect([edit.start, edit.end]);
  };

  const count = value.split("\n").length;
  return (
    <>
      <div className="dbg-editor">
        <pre ref={gutter} className="dbg-gutter" aria-hidden="true">{Array.from({ length: count }, (_, i) => i + 1).join("\n")}</pre>
        <textarea
          ref={area} className="dbg-edit" aria-label="C source" aria-describedby="dbg-edit-help" spellCheck={false} wrap="off"
          value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={onKeyDown}
          onScroll={(e) => { if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop; }}
        />
      </div>
      <p id="dbg-edit-help" className="dbg-edit-help">Tab indents, Shift+Tab outdents. Press Escape, then Tab, to leave the editor.</p>
    </>
  );
}
