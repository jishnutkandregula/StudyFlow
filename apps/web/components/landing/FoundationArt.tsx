/**
 * Small diagrams for the foundations columns. Each one shows the behaviour its
 * column describes and nothing more: a review step you can deselect, the kinds
 * of input behind an estimate, and busy time holding its place.
 *
 * Decorative and aria-hidden — the column text carries the meaning. The
 * estimate panel deliberately shows no total and no split, because the weights
 * are not a published figure and a bar with numbers on it would read as one.
 */

export function ImportArt() {
  const rows: [string, string, boolean][] = [
    ["CSE 101", "Problem set 4", true],
    ["STAT 131", "Lab report", true],
    ["WRIT 2", "Reading response", true],
    ["CSE 101", "Optional practice", false],
  ];
  return <div className="sf-found-art" aria-hidden="true">
    <div className="sf-found-head"><span>REVIEW BEFORE IMPORT</span><span>3 of 4</span></div>
    <ul className="sf-found-rows">
      {rows.map(([course, title, on], i) =>
        <li key={i} className={on ? "is-on" : ""}><i /><strong>{course}</strong><span>{title}</span></li>)}
    </ul>
  </div>;
}

export function EstimateArt() {
  const parts = ["a", "b", "c"] as const;
  return <div className="sf-found-art" aria-hidden="true">
    <div className="sf-found-head"><span>WHAT SHAPES AN ESTIMATE</span></div>
    <div className="sf-found-bar">{parts.map(p => <i key={p} className={`p-${p}`} />)}</div>
    <ul className="sf-found-key">
      <li><i className="p-a" />Assignment type</li>
      <li><i className="p-b" />Stated length</li>
      <li><i className="p-c" />Your logged pace</li>
    </ul>
  </div>;
}

export function ProtectArt() {
  const blocks: [string, string, "busy" | "sess"][] = [
    ["Class", "Canvas", "busy"],
    ["STAT 131", "50 min", "sess"],
    ["Shift", "Calendar", "busy"],
    ["WRIT 2", "40 min", "sess"],
  ];
  return <div className="sf-found-art" aria-hidden="true">
    <div className="sf-found-head"><span>ONE TUESDAY</span><span>Busy time held</span></div>
    <div className="sf-found-day">
      {blocks.map(([label, note, kind], i) =>
        <div key={i} className={`sf-found-block is-${kind}`}><strong>{label}</strong><span>{note}</span></div>)}
    </div>
  </div>;
}
