import { Link } from 'react-router-dom';

const ITEMS = [
  ['/week', 'Week & score', 'Weekly targets, score and history'],
  ['/weight', 'Body weight', 'Morning weight and 7-day trend'],
  ['/notes', 'Notes', 'Folders, tags and search'],
  ['/routines', 'Routines', 'Edit daily and day-specific items'],
  ['/settings', 'Settings', 'Targets, OneDrive sync, export and import'],
] as const;

export default function More() {
  return (
    <>
      <div className="topbar"><h1>More</h1></div>
      {ITEMS.map(([to, title, sub]) => (
        <Link key={to} to={to} className="card link">
          <div style={{ fontWeight: 600 }}>{title}</div>
          <div className="muted small">{sub}</div>
        </Link>
      ))}
      <div className="card" style={{ opacity: 0.6 }}>
        <div style={{ fontWeight: 600 }}>Training · Finances</div>
        <div className="muted small">Coming in the next stages</div>
      </div>
    </>
  );
}
