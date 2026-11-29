import '../styles/tables.css';

export function TableFrame({ label = 'Daftar data', className = '', children }) {
  return <div className={`sim-table-frame ${className}`} tabIndex={0} role="region" aria-label={label}>{children}</div>;
}

export function TableIdentity({ title, subtitle, onOpen }) {
  return <div className="sim-table-identity">{onOpen ? <button type="button" className="sim-table-name" onClick={onOpen}>{title}</button> : <strong>{title}</strong>}{subtitle && <span className="sim-table-subtitle">{subtitle}</span>}</div>;
}

export function TableToolbar({ label = 'Pencarian dan filter', children }) {
  return <div className="sim-table-toolbar" role="group" aria-label={label}>{children}</div>;
}

export function StatusTabs({ label, value, options, onChange }) {
  return <div className="sim-status-tabs" role="group" aria-label={label}>{options.map(([key, text]) => <button type="button" key={key} aria-pressed={value === key} onClick={() => onChange(key)}>{text}</button>)}</div>;
}
