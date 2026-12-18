import {
  useEffect,
  useState,
  type ButtonHTMLAttributes,
  type ChangeEvent,
  type FC,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';
import { fetchApiHealth, fetchCurrentUser, signInUrl, type AuthUser } from '../services/api';

export type IconName =
  | 'home'
  | 'upload'
  | 'check'
  | 'delete'
  | 'error'
  | 'image'
  | 'person'
  | 'video'
  | 'send'
  | 'plus'
  | 'search'
  | 'copy'
  | 'close'
  | 'sparkle'
  | 'database'
  | 'layers'
  | 'shield';

export function Icon({ name }: { name: IconName }) {
  const paths: Record<IconName, ReactNode> = {
    home: (
      <>
        <rect x="3" y="3" width="7" height="9" rx="1.5" />
        <rect x="14" y="3" width="7" height="5" rx="1.5" />
        <rect x="14" y="12" width="7" height="9" rx="1.5" />
        <rect x="3" y="16" width="7" height="5" rx="1.5" />
      </>
    ),
    upload: (
      <>
        <path d="M12 16V4m0 0L7 9m5-5 5 5" />
        <path d="M4 16v4h16v-4" />
      </>
    ),
    check: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="m8 12 2.5 2.5L16 9" />
      </>
    ),
    delete: <path d="M4 7h16M10 11v6m4-6v6M6 7l1 14h10l1-14M9 7V4h6v3" />,
    error: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v6m0 4h.01" />
      </>
    ),
    image: (
      <>
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <circle cx="8.5" cy="9" r="1.5" />
        <path d="m21 15-5-5L5 20" />
      </>
    ),
    person: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21a8 8 0 0 1 16 0" />
      </>
    ),
    video: (
      <>
        <rect x="3" y="5" width="13" height="14" rx="2" />
        <path d="m16 10 5-3v10l-5-3z" />
      </>
    ),
    send: (
      <>
        <path d="m22 2-7 20-4-9-9-4z" />
        <path d="M22 2 11 13" />
      </>
    ),
    plus: <path d="M12 5v14M5 12h14" />,
    search: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </>
    ),
    copy: (
      <>
        <rect x="9" y="9" width="11" height="11" rx="2" />
        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
      </>
    ),
    close: <path d="M18 6 6 18M6 6l12 12" />,
    sparkle: (
      <>
        <path d="m12 3 1.8 4.6L18.5 9.5l-4.7 1.9L12 16l-1.8-4.6L5.5 9.5l4.7-1.9Z" />
        <path d="M19 16v4M17 18h4" />
      </>
    ),
    database: (
      <>
        <ellipse cx="12" cy="5" rx="8" ry="3" />
        <path d="M4 5v6c0 1.66 3.58 3 8 3s8-1.34 8-3V5" />
        <path d="M4 11v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6" />
      </>
    ),
    layers: (
      <>
        <path d="m12 2 9 4.5-9 4.5-9-4.5Z" />
        <path d="m3 12 9 4.5 9-4.5" />
        <path d="m3 17.5 9 4.5 9-4.5" />
      </>
    ),
    shield: <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />,
  };
  return (
    <svg
      className="app-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {paths[name]}
    </svg>
  );
}

type IconProps = { 'aria-hidden'?: string | boolean };
export const ImageRegular: FC<IconProps> = () => <Icon name="image" />;
export const HomeRegular: FC<IconProps> = () => <Icon name="home" />;
export const ArrowUploadRegular: FC<IconProps> = () => <Icon name="upload" />;
export const PersonRegular: FC<IconProps> = () => <Icon name="person" />;
export const VideoRegular: FC<IconProps> = () => <Icon name="video" />;
export const CheckmarkCircleRegular: FC<IconProps> = () => <Icon name="check" />;
export const ErrorCircleRegular: FC<IconProps> = () => <Icon name="error" />;
export const DeleteRegular: FC<IconProps> = () => <Icon name="delete" />;

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  appearance?: 'primary' | 'secondary' | 'subtle';
  size?: 'small' | 'large';
  as?: 'a';
  href?: string;
  icon?: ReactNode;
};

export function Button({
  appearance = 'secondary',
  size,
  as,
  href,
  icon,
  className = '',
  children,
  type,
  ...props
}: ButtonProps) {
  const classes = `fui-Button button-${appearance}${size ? ` button-${size}` : ''} ${className}`.trim();
  if (as === 'a') {
    return (
      <a className={classes} href={href}>
        {icon}
        {children}
      </a>
    );
  }
  return (
    <button className={classes} type={type ?? 'button'} {...props}>
      {icon}
      {children}
    </button>
  );
}

export function Card({
  className = '',
  children,
  ...props
}: { className?: string; appearance?: 'outline'; children: ReactNode } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`fui-Card ${className}`.trim()} {...props}>
      {children}
    </div>
  );
}

type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> & {
  value: string;
  onChange?: (event: ChangeEvent<HTMLInputElement>, data: { value: string }) => void;
};

export function Input({ className = '', onChange, ...props }: InputProps) {
  return (
    <input
      className={`fui-Input ${className}`.trim()}
      {...props}
      onChange={(event) => onChange?.(event, { value: event.currentTarget.value })}
    />
  );
}

export function Field({
  label,
  size,
  required,
  children,
}: {
  label: string;
  size?: 'small';
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <label className={`fui-Field${size === 'small' ? ' field-small' : ''}`}>
      <span className="fui-Field__label">
        {label}
        {required ? ' *' : ''}
      </span>
      {children}
    </label>
  );
}

export function MessageBar({ intent, children }: { intent: 'error' | 'success'; children: ReactNode }) {
  return (
    <div className={`fui-MessageBar message-${intent}`} role={intent === 'error' ? 'alert' : 'status'}>
      {children}
    </div>
  );
}

export function MessageBarBody({ children }: { children: ReactNode }) {
  return <div className="fui-MessageBarBody">{children}</div>;
}

export function ProgressBar({ thickness }: { thickness?: 'medium' }) {
  return (
    <div
      className={`fui-ProgressBar progress-${thickness ?? 'medium'}`}
      role="progressbar"
      aria-label="Upload in progress"
    >
      <span />
    </div>
  );
}

export function Spinner({ size, label }: { size?: 'small' | 'tiny'; label?: string }) {
  return (
    <span className={`fui-Spinner spinner-${size ?? 'small'}`} role="status">
      {label && <span className="spinner-label">{label}</span>}
    </span>
  );
}

export function WorkspaceShell({
  active,
  breadcrumb,
  children,
  flush = false,
}: {
  active: 'home' | 'media' | 'ai';
  breadcrumb: string;
  children: ReactNode;
  flush?: boolean;
}) {
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [health, setHealth] = useState<'checking' | 'ok' | 'degraded'>('checking');
  const [dbState, setDbState] = useState<string>('checking');

  useEffect(() => {
    let activeRequest = true;
    fetchCurrentUser()
      .then((user) => {
        if (activeRequest) setCurrentUser(user);
      })
      .catch(() => undefined);

    fetchApiHealth()
      .then((res) => {
        if (activeRequest) {
          setHealth(res.status);
          setDbState(res.database);
        }
      })
      .catch(() => {
        if (activeRequest) {
          setHealth('degraded');
          setDbState('unavailable');
        }
      });

    return () => {
      activeRequest = false;
    };
  }, []);

  const userInitial = (currentUser?.name?.[0] || 'T').toUpperCase();

  return (
    <div className="enterprise-shell">
      <aside className="exec-rail" aria-label="Workspace navigation">
        <div className="rail-brand-wrap">
          <a className="rail-brand" href="/">
            <span className="brand-mark" aria-hidden="true">
              M
            </span>
            <span className="rail-brand-copy">
              <strong>MBCT Ops</strong>
              <span>Marine Intelligence</span>
            </span>
          </a>
          <span className="env-badge">INTERNAL</span>
        </div>

        <div className="rail-section">
          <p className="rail-label">Platform</p>
          <nav className="rail-nav">
            <a className={active === 'home' ? 'rail-link active' : 'rail-link'} href="/">
              <Icon name="home" />
              <span>Executive Overview</span>
            </a>
            <a className="rail-link" href="/#catalog">
              <Icon name="layers" />
              <span>Species Catalog</span>
            </a>
            <a className={active === 'media' ? 'rail-link active' : 'rail-link'} href="/admin/media">
              <Icon name="database" />
              <span>Media Registry</span>
            </a>
            <a className={active === 'ai' ? 'rail-link active' : 'rail-link'} href="/ai/assistant">
              <Icon name="sparkle" />
              <span>AI Research Copilot</span>
            </a>
          </nav>
        </div>

        <div className="rail-section">
          <p className="rail-label">Quick Actions</p>
          <nav className="rail-nav">
            <a className="rail-link" href="/admin/media#upload-panel">
              <Icon name="upload" />
              <span>Batch Upload</span>
            </a>
            <a className="rail-link" href="/admin/media#records-heading">
              <Icon name="shield" />
              <span>Metadata Audit</span>
            </a>
          </nav>
        </div>

        <div className="rail-footer">
          <div className="rail-telemetry-card">
            <div className="telemetry-row">
              <span className="telemetry-key">API Gateway</span>
              <span className={`telemetry-val state-${health}`}>
                {health === 'ok' ? 'Online' : health === 'degraded' ? 'Degraded' : 'Checking'}
              </span>
            </div>
            <div className="telemetry-row">
              <span className="telemetry-key">PostgreSQL</span>
              <span className={`telemetry-val state-${dbState === 'ok' ? 'ok' : 'degraded'}`}>
                {dbState === 'ok' ? 'Connected' : dbState}
              </span>
            </div>
            <div className="telemetry-row">
              <span className="telemetry-key">Asset CDN</span>
              <span className="telemetry-val state-ok">Cloudinary</span>
            </div>
          </div>
        </div>
      </aside>

      <div className="workspace-stage">
        <header className="command-topbar">
          <div className="topbar-left">
            <a className="mobile-brand" href="/">
              <span className="brand-mark" aria-hidden="true">
                M
              </span>
              <strong>MBCT Ops</strong>
            </a>
            <div className="topbar-breadcrumb" aria-label="Breadcrumb">
              <span>MBCT Internal</span>
              <span className="crumb-sep">/</span>
              <strong>{breadcrumb}</strong>
            </div>
            <nav className="mobile-nav" aria-label="Compact navigation">
              <a className={active === 'home' ? 'active' : ''} href="/">
                Overview
              </a>
              <a className={active === 'media' ? 'active' : ''} href="/admin/media">
                Registry
              </a>
              <a className={active === 'ai' ? 'active' : ''} href="/ai/assistant">
                Copilot
              </a>
            </nav>
          </div>

          <div className="topbar-right">
            <span className={`system-status-pill status-${health}`}>
              <span className="status-indicator" aria-hidden="true" />
              <span>{health === 'ok' ? 'All Systems Operational' : health === 'degraded' ? 'Degraded' : 'Checking…'}</span>
            </span>

            {currentUser ? (
              <a className="account-chip authenticated" href="/.auth/logout?post_logout_redirect_uri=/">
                <span className="avatar-dot" aria-hidden="true">
                  {userInitial}
                </span>
                <span className="account-name">{currentUser.name}</span>
                <span className="account-action">Sign out</span>
              </a>
            ) : (
              <a className="account-chip" href={signInUrl}>
                <PersonRegular aria-hidden="true" />
                <span>Team Sign In</span>
              </a>
            )}
          </div>
        </header>

        <div className={flush ? 'stage-body flush' : 'stage-body'}>{children}</div>

        {!flush && (
          <footer className="workspace-footer">
            <span>MBCT Internal Operations Platform · Marine Biodiversity Conservation Trust</span>
            <span>PostgreSQL + Cloudinary + Azure Functions v2 · © 2026 MBCT</span>
          </footer>
        )}
      </div>
    </div>
  );
}
