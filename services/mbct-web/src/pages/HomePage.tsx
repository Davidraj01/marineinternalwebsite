import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUploadRegular,
  Button,
  Card,
  Icon,
  ImageRegular,
  Input,
  MessageBar,
  MessageBarBody,
  VideoRegular,
  WorkspaceShell,
} from '../components/ui';
import { fetchMediaRecords } from '../services/api';
import type { MediaRecord } from '../types/media';
import { isSafeHttpUrl } from '../utils/format';

export function HomePage() {
  const [records, setRecords] = useState<MediaRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [mediaFilter, setMediaFilter] = useState<'all' | 'image' | 'video'>('all');
  const [inspectedRecord, setInspectedRecord] = useState<MediaRecord | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    fetchMediaRecords(controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setRecords(items);
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Could not load media records.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!inspectedRecord) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setInspectedRecord(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inspectedRecord]);

  const stats = useMemo(() => {
    const total = records.length;
    const speciesCount = new Set(records.map((r) => r.species_id)).size;
    const images = records.filter((r) => r.media_type === 'image').length;
    const videos = records.filter((r) => r.media_type === 'video').length;
    const attributed = records.filter((r) => Boolean(r.photographer?.trim() || r.license?.trim())).length;
    const attributionPct = total > 0 ? Math.round((attributed / total) * 100) : 0;
    const imagePct = total > 0 ? Math.round((images / total) * 100) : 0;
    const videoPct = total > 0 ? 100 - imagePct : 0;
    return { total, speciesCount, images, videos, attributed, attributionPct, imagePct, videoPct };
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((record) => {
      const matchesType = mediaFilter === 'all' || record.media_type === mediaFilter;
      if (!matchesType) return false;
      if (!q) return true;
      const haystack = [
        record.common_name_en,
        record.scientific_name,
        record.caption,
        record.photographer,
        record.license,
        `species ${record.species_id}`,
        `#${record.species_id}`,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [records, searchQuery, mediaFilter]);

  const copyAssetUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // Clipboard unavailable.
    }
  };

  // SVG Donut ring geometry (r = 38 => circumference ~ 238.76)
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const imageStroke = (stats.imagePct / 100) * circumference;

  return (
    <WorkspaceShell active="home" breadcrumb="Executive Overview">
      <main className="overview-content">
        <section className="hero-panel">
          <img
            className="hero-background"
            src="/media/Sea_Turtle.jpg"
            alt="Marine conservation field observation background"
          />
          <div className="hero-overlay" />
          <div className="hero-content-grid">
            <div className="hero-copy">
              <p className="eyebrow-pill">
                <span className="hero-status-dot" /> MBCT Internal Operations Suite
              </p>
              <h1>Marine Biodiversity Command Center</h1>
              <p className="hero-description">
                Unified internal portal for field media ingestion, taxonomic attribution governance, and bilingual
                conservation intelligence.
              </p>
              <div className="hero-actions">
                <Button as="a" href="/admin/media" appearance="primary" size="large" icon={<ArrowUploadRegular />}>
                  Ingest &amp; Manage Assets
                </Button>
                <Button as="a" href="/ai/assistant" appearance="secondary" size="large" icon={<Icon name="sparkle" />}>
                  Launch Research Copilot
                </Button>
              </div>
            </div>

            <aside className="hero-telemetry-widget" aria-label="Media distribution and governance telemetry">
              <div className="widget-header">
                <span>Collection Telemetry</span>
                <span className="live-tag">LIVE SYNC</span>
              </div>
              <div className="widget-body">
                <div className="donut-wrap" aria-hidden="true">
                  <svg viewBox="0 0 100 100" className="donut-svg">
                    <circle cx="50" cy="50" r={radius} className="donut-track" />
                    <circle
                      cx="50"
                      cy="50"
                      r={radius}
                      className="donut-segment-images"
                      strokeDasharray={`${imageStroke} ${circumference}`}
                      transform="rotate(-90 50 50)"
                    />
                  </svg>
                  <div className="donut-center">
                    <strong>{stats.total}</strong>
                    <span>Assets</span>
                  </div>
                </div>

                <div className="widget-breakdown">
                  <div className="breakdown-row">
                    <span className="dot-swatch swatch-teal" />
                    <span className="breakdown-label">Photographs</span>
                    <strong className="breakdown-val">{stats.imagePct}%</strong>
                  </div>
                  <div className="breakdown-row">
                    <span className="dot-swatch swatch-slate" />
                    <span className="breakdown-label">Field Videos</span>
                    <strong className="breakdown-val">{stats.videoPct}%</strong>
                  </div>
                  <div className="governance-meter">
                    <div className="governance-label">
                      <span>Attribution Coverage</span>
                      <strong>{stats.attributionPct}%</strong>
                    </div>
                    <div className="governance-bar">
                      <span style={{ width: `${stats.attributionPct}%` }} />
                    </div>
                  </div>
                </div>
              </div>
            </aside>
          </div>
        </section>

        <section className="kpi-strip" aria-label="Repository key metrics">
          <article className="kpi-card">
            <div className="kpi-top">
              <span className="kpi-label">Total Media Records</span>
              <span className="kpi-icon-badge badge-teal">
                <Icon name="database" />
              </span>
            </div>
            <strong className="kpi-value">{stats.total}</strong>
            <div className="kpi-foot">
              <span className="kpi-pill pill-neutral">PostgreSQL + CDN</span>
            </div>
          </article>

          <article className="kpi-card">
            <div className="kpi-top">
              <span className="kpi-label">Documented Species</span>
              <span className="kpi-icon-badge badge-indigo">
                <Icon name="layers" />
              </span>
            </div>
            <strong className="kpi-value">{stats.speciesCount}</strong>
            <div className="kpi-foot">
              <span className="kpi-pill pill-neutral">Active taxonomy IDs</span>
            </div>
          </article>

          <article className="kpi-card">
            <div className="kpi-top">
              <span className="kpi-label">High-Res Photographs</span>
              <span className="kpi-icon-badge badge-emerald">
                <ImageRegular />
              </span>
            </div>
            <strong className="kpi-value">{stats.images}</strong>
            <div className="kpi-foot">
              <span className="kpi-pill pill-emerald">{stats.imagePct}% of catalog</span>
            </div>
          </article>

          <article className="kpi-card">
            <div className="kpi-top">
              <span className="kpi-label">Video Observations</span>
              <span className="kpi-icon-badge badge-amber">
                <VideoRegular />
              </span>
            </div>
            <strong className="kpi-value">{stats.videos}</strong>
            <div className="kpi-foot">
              <span className="kpi-pill pill-neutral">{stats.attributed} attributed assets</span>
            </div>
          </article>
        </section>

        <section className="species-section" id="catalog">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Asset Repository</p>
              <h2>Species Media Catalog</h2>
            </div>
            <div className="catalog-actions">
              <span className="results-counter">
                Showing {filteredRecords.length} of {records.length} assets
              </span>
              <Button as="a" href="/admin/media" appearance="secondary">
                Open Registry Table
              </Button>
            </div>
          </div>

          <div className="featured-tools">
            <div className="search-input-wrap">
              <Icon name="search" />
              <Input
                className="featured-search"
                value={searchQuery}
                placeholder="Search species, scientific name, caption, photographer, or #ID…"
                aria-label="Filter media catalog"
                onChange={(_, data) => setSearchQuery(data.value)}
              />
            </div>
            <div className="media-filter" role="group" aria-label="Filter by media type">
              {(['all', 'image', 'video'] as const).map((filter) => (
                <button
                  type="button"
                  key={filter}
                  className={mediaFilter === filter ? 'active' : ''}
                  aria-pressed={mediaFilter === filter}
                  onClick={() => setMediaFilter(filter)}
                >
                  {filter === 'all'
                    ? `All (${records.length})`
                    : filter === 'image'
                      ? `Images (${stats.images})`
                      : `Videos (${stats.videos})`}
                </button>
              ))}
            </div>
          </div>

          {loading && (
            <div className="species-grid" aria-label="Loading catalog assets">
              {[1, 2, 3].map((slot) => (
                <div className="skeleton-card" key={slot}>
                  <div className="skeleton-media shimmer" />
                  <div className="skeleton-body">
                    <div className="skeleton-line short shimmer" />
                    <div className="skeleton-line title shimmer" />
                    <div className="skeleton-line shimmer" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {error && (
            <MessageBar intent="error">
              <MessageBarBody>{error}</MessageBarBody>
            </MessageBar>
          )}

          {!loading && !error && filteredRecords.length === 0 && (
            <div className="featured-empty-state">
              <h3>No matching assets found</h3>
              <p>Adjust your search query or clear the media type filter to view all internal records.</p>
              <Button
                appearance="secondary"
                onClick={() => {
                  setSearchQuery('');
                  setMediaFilter('all');
                }}
              >
                Reset filters
              </Button>
            </div>
          )}

          {!loading && !error && filteredRecords.length > 0 && (
            <div className="species-grid">
              {filteredRecords.map((record) => {
                const title =
                  record.common_name_en?.trim() ||
                  record.scientific_name?.trim() ||
                  `Species #${record.species_id}`;
                const previewImage = record.media_type === 'video' ? record.thumbnail_url : record.file_url;

                return (
                  <Card
                    className="species-card interactive-card"
                    appearance="outline"
                    key={record.id}
                    tabIndex={0}
                    role="button"
                    aria-label={`Inspect ${title} asset #${record.id}`}
                    onClick={() => {
                      setCopiedUrl(false);
                      setInspectedRecord(record);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        setCopiedUrl(false);
                        setInspectedRecord(record);
                      }
                    }}
                  >
                    <div className="species-image">
                      {record.media_type === 'video' && !previewImage ? (
                        <video className="species-video" src={record.file_url} preload="metadata" muted />
                      ) : previewImage ? (
                        <img src={previewImage} alt={record.caption || title} loading="lazy" />
                      ) : (
                        <div className="media-placeholder">
                          {record.media_type === 'video' ? <VideoRegular /> : <ImageRegular />}
                          <span>No preview available</span>
                        </div>
                      )}
                      <span className="species-type">
                        {record.media_type === 'video' ? <VideoRegular /> : <ImageRegular />}
                        {record.media_type}
                      </span>
                      <span className="species-id-pill">Species #{record.species_id}</span>
                    </div>
                    <div className="species-card-content">
                      <div className="card-header-row">
                        <p className="card-kicker">REC-{String(record.id).padStart(4, '0')}</p>
                        {record.license ? (
                          <span className="license-badge">{record.license}</span>
                        ) : (
                          <span className="license-badge muted">Unlicensed</span>
                        )}
                      </div>
                      <h3>{title}</h3>
                      {record.scientific_name && <p className="scientific-name">{record.scientific_name}</p>}
                      <p className="card-caption">{record.caption}</p>
                      <div className="card-meta-footer">
                        <span>{record.photographer?.trim() || 'Attribution pending'}</span>
                        <span className="card-link">Inspect →</span>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </section>

        <section className="conservation-grid" aria-label="Internal operational modules">
          <a href="/admin/media#upload-panel">
            <article>
              <div className="module-top">
                <span className="module-icon">
                  <ArrowUploadRegular />
                </span>
                <span className="module-status">Batch Pipeline</span>
              </div>
              <h2>Bulk Media Ingestion</h2>
              <p>
                Parallel Cloudinary uploads with transactional PostgreSQL commits and automatic orphan rollback
                protection.
              </p>
            </article>
          </a>
          <a href="/admin/media#records-heading">
            <article>
              <div className="module-top">
                <span className="module-icon">
                  <Icon name="shield" />
                </span>
                <span className="module-status">EasyAuth Protected</span>
              </div>
              <h2>Metadata Governance</h2>
              <p>
                Audit captions, species taxonomy IDs, photographer attribution, source citations, and video poster
                thumbnails.
              </p>
            </article>
          </a>
          <a href="/ai/assistant">
            <article>
              <div className="module-top">
                <span className="module-icon">
                  <Icon name="sparkle" />
                </span>
                <span className="module-status">Bilingual EN / TA</span>
              </div>
              <h2>AI Research Copilot</h2>
              <p>
                Science-grounded marine taxonomy and conservation research assistant supporting English and Tamil
                queries.
              </p>
            </article>
          </a>
        </section>
      </main>

      {inspectedRecord && (
        <div className="modal-overlay" onClick={() => setInspectedRecord(null)}>
          <Card
            className="inspector-modal"
            appearance="outline"
            role="dialog"
            aria-modal="true"
            aria-labelledby="inspector-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="inspector-header">
              <div>
                <p className="eyebrow">Asset Inspector · REC-{String(inspectedRecord.id).padStart(4, '0')}</p>
                <h2 id="inspector-title">
                  {inspectedRecord.common_name_en?.trim() ||
                    inspectedRecord.scientific_name?.trim() ||
                    `Species #${inspectedRecord.species_id}`}
                </h2>
                {inspectedRecord.scientific_name && (
                  <p className="scientific-name">{inspectedRecord.scientific_name}</p>
                )}
              </div>
              <Button
                appearance="subtle"
                aria-label="Close inspector"
                icon={<Icon name="close" />}
                onClick={() => setInspectedRecord(null)}
              />
            </div>

            <div className="inspector-media-box">
              {inspectedRecord.media_type === 'video' ? (
                <video
                  src={inspectedRecord.file_url}
                  poster={inspectedRecord.thumbnail_url || undefined}
                  controls
                  preload="metadata"
                />
              ) : (
                <img src={inspectedRecord.file_url} alt={inspectedRecord.caption} />
              )}
            </div>

            <dl className="inspector-meta-grid">
              <div>
                <dt>Species ID</dt>
                <dd className="mono-val">#{inspectedRecord.species_id}</dd>
              </div>
              <div>
                <dt>Media Type</dt>
                <dd style={{ textTransform: 'capitalize' }}>{inspectedRecord.media_type}</dd>
              </div>
              <div>
                <dt>Photographer</dt>
                <dd>{inspectedRecord.photographer || 'Not specified'}</dd>
              </div>
              <div>
                <dt>License</dt>
                <dd>{inspectedRecord.license || 'Not specified'}</dd>
              </div>
              <div className="full-span">
                <dt>Caption</dt>
                <dd>{inspectedRecord.caption}</dd>
              </div>
              {isSafeHttpUrl(inspectedRecord.source_url) && (
                <div className="full-span">
                  <dt>Source Citation</dt>
                  <dd>
                    <a
                      className="text-link"
                      href={inspectedRecord.source_url ?? undefined}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {inspectedRecord.source_url}
                    </a>
                  </dd>
                </div>
              )}
            </dl>

            <div className="modal-actions">
              <Button
                appearance="secondary"
                icon={<Icon name="copy" />}
                onClick={() => void copyAssetUrl(inspectedRecord.file_url)}
              >
                {copiedUrl ? 'CDN URL Copied' : 'Copy CDN URL'}
              </Button>
              <Button as="a" href="/admin/media" appearance="primary">
                Edit in Media Registry
              </Button>
            </div>
          </Card>
        </div>
      )}
    </WorkspaceShell>
  );
}
