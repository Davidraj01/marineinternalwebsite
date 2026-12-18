import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import {
  ArrowUploadRegular,
  Button,
  Card,
  CheckmarkCircleRegular,
  DeleteRegular,
  ErrorCircleRegular,
  Field,
  Icon,
  ImageRegular,
  Input,
  MessageBar,
  MessageBarBody,
  PersonRegular,
  ProgressBar,
  Spinner,
  VideoRegular,
  WorkspaceShell,
} from '../components/ui';
import {
  ADMIN_ROLES,
  fetchCurrentUser,
  fetchMediaRecords,
  hasAnyRole,
  signInUrlFor,
  updateMediaRecord,
  uploadBulkMedia,
  uploadMediaThumbnail,
} from '../services/api';
import type { MediaRecord, UploadItem } from '../types/media';
import { formatBytes, isSafeHttpUrl } from '../utils/format';

export function MediaLibraryPage() {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [authError, setAuthError] = useState('');
  const [records, setRecords] = useState<MediaRecord[]>([]);
  const [recordsLoading, setRecordsLoading] = useState(false);
  const [recordsError, setRecordsError] = useState('');
  const [tableSearch, setTableSearch] = useState('');
  const [tableFilter, setTableFilter] = useState<'all' | 'image' | 'video'>('all');
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [items, setItems] = useState<UploadItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [notice, setNotice] = useState('');
  const [thumbnailBusyId, setThumbnailBusyId] = useState<number | null>(null);
  const [thumbnailError, setThumbnailError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const pendingCount = useMemo(() => items.filter((item) => item.status === 'queued').length, [items]);
  const [editingRecord, setEditingRecord] = useState<MediaRecord | null>(null);
  const [editForm, setEditForm] = useState({
    speciesId: '',
    caption: '',
    photographer: '',
    license: '',
    sourceUrl: '',
  });
  const [editError, setEditError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    fetchCurrentUser()
      .then((user) => {
        if (active) setAuthenticated(hasAnyRole(user, ADMIN_ROLES));
      })
      .catch((error: unknown) => {
        if (active) {
          setAuthenticated(false);
          setAuthError(error instanceof Error ? error.message : 'Could not check sign-in status.');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const loadRecords = useCallback(async () => {
    setRecordsLoading(true);
    setRecordsError('');
    try {
      const data = await fetchMediaRecords();
      setRecords(data);
    } catch (error) {
      setRecordsError(error instanceof Error ? error.message : 'Could not load media records.');
    } finally {
      setRecordsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authenticated) {
      void loadRecords();
    }
  }, [authenticated, loadRecords]);

  useEffect(() => {
    if (!editingRecord) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) setEditingRecord(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [editingRecord, saving]);

  const filteredRecords = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return records.filter((record) => {
      if (tableFilter !== 'all' && record.media_type !== tableFilter) return false;
      if (!q) return true;
      const haystack = [
        record.common_name_en,
        record.scientific_name,
        record.caption,
        record.photographer,
        record.license,
        String(record.species_id),
        String(record.id),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [records, tableSearch, tableFilter]);

  const copyRecordUrl = async (record: MediaRecord) => {
    try {
      await navigator.clipboard.writeText(record.file_url);
      setCopiedId(record.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === record.id ? null : prev)), 1800);
    } catch {
      setRecordsError('Could not copy URL to clipboard.');
    }
  };

  const addFiles = (selectedFiles: FileList | File[]) => {
    const newItems = Array.from(selectedFiles).map((file) => {
      const supported = file.type.startsWith('image/') || file.type.startsWith('video/');
      return {
        id: crypto.randomUUID(),
        file,
        speciesId: '3',
        caption: file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '),
        photographer: '',
        license: '',
        sourceUrl: '',
        status: supported ? ('queued' as const) : ('failed' as const),
        error: supported ? undefined : 'Choose an image or video file.',
      };
    });
    setItems((current) => [...current, ...newItems]);
    setUploadError('');
    setNotice('');
  };

  const updateItem = (
    id: string,
    field: 'speciesId' | 'caption' | 'photographer' | 'license' | 'sourceUrl',
    value: string,
  ) => {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, [field]: value } : item)));
  };

  const removeItem = (id: string) => {
    setItems((current) => current.filter((item) => item.id !== id));
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (event.dataTransfer.files.length) {
      addFiles(event.dataTransfer.files);
    }
  };

  const uploadFiles = async () => {
    const queued = items.filter((item) => item.status === 'queued');
    if (!queued.length) {
      setUploadError('Add at least one valid image or video before uploading.');
      return;
    }
    const missingCaption = queued.find((item) => !item.caption.trim());
    if (missingCaption) {
      setUploadError(`Add a caption for ${missingCaption.file.name} before uploading.`);
      return;
    }
    if (queued.some((item) => !/^\d+$/.test(item.speciesId) || Number(item.speciesId) < 1)) {
      setUploadError('Species ID must be a positive whole number for every selected file.');
      return;
    }
    const invalidSource = queued.find((item) => item.sourceUrl.trim() && !isSafeHttpUrl(item.sourceUrl.trim()));
    if (invalidSource) {
      setUploadError(`Source URL for ${invalidSource.file.name} must start with http:// or https://.`);
      return;
    }

    setUploading(true);
    setUploadError('');
    setNotice('');
    setItems((current) => current.map((item) => (item.status === 'queued' ? { ...item, status: 'uploading' } : item)));

    const formData = new FormData();
    const metadata = queued.map((item) => ({
      clientId: item.id,
      fileName: item.file.name,
      speciesId: Number(item.speciesId),
      mediaType: item.file.type.startsWith('video/') ? 'video' : 'image',
      caption: item.caption.trim(),
      photographer: item.photographer.trim() || null,
      license: item.license.trim() || null,
      sourceUrl: item.sourceUrl.trim() || null,
    }));
    queued.forEach((item) => formData.append('files', item.file, item.file.name));
    formData.append('metadata', JSON.stringify(metadata));

    try {
      const results = await uploadBulkMedia(formData);
      if (results.length !== queued.length) {
        throw new Error('The upload API returned an incomplete per-file result.');
      }
      const resultsById = new Map(results.map((result) => [result.clientId, result]));
      if (
        resultsById.size !== queued.length ||
        queued.some((item) => !resultsById.has(item.id)) ||
        results.some((result) => result.status !== 'uploaded' && result.status !== 'failed')
      ) {
        throw new Error('The upload API returned invalid per-file results.');
      }
      const successCount = results.filter((result) => result.status === 'uploaded').length;
      setItems((current) =>
        current.map((item) => {
          if (item.status !== 'uploading') return item;
          const result = resultsById.get(item.id);
          if (!result) {
            return { ...item, status: 'failed', error: 'The server did not return a result for this file.' };
          }
          if (result.status === 'uploaded') {
            return { ...item, status: 'uploaded' };
          }
          return { ...item, status: 'failed', error: result.error ?? 'Upload failed.' };
        }),
      );
      setNotice(`${successCount} of ${queued.length} file${queued.length === 1 ? '' : 's'} uploaded successfully.`);
      await loadRecords();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Upload request failed.';
      setItems((current) =>
        current.map((item) => (item.status === 'uploading' ? { ...item, status: 'failed', error: message } : item)),
      );
      setUploadError(message);
    } finally {
      setUploading(false);
    }
  };

  const handleThumbnailUpload = (recordId: number) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/webp,image/gif';
    input.onchange = async (event) => {
      const file = (event.target as HTMLInputElement).files?.[0];
      if (!file) return;
      setThumbnailBusyId(recordId);
      setThumbnailError('');
      try {
        await uploadMediaThumbnail(recordId, file);
        await loadRecords();
      } catch (error) {
        setThumbnailError(error instanceof Error ? error.message : 'Failed to upload thumbnail.');
      } finally {
        setThumbnailBusyId(null);
      }
    };
    input.click();
  };

  const openEditModal = (record: MediaRecord) => {
    setEditingRecord(record);
    setEditForm({
      speciesId: String(record.species_id),
      caption: record.caption,
      photographer: record.photographer || '',
      license: record.license || '',
      sourceUrl: record.source_url || '',
    });
    setEditError('');
  };

  const closeEditModal = () => {
    setEditingRecord(null);
    setEditForm({
      speciesId: '',
      caption: '',
      photographer: '',
      license: '',
      sourceUrl: '',
    });
    setEditError('');
  };

  const saveEdit = async () => {
    if (!editingRecord) return;

    const speciesIdNum = Number(editForm.speciesId);
    if (!/^\d+$/.test(editForm.speciesId) || speciesIdNum < 1) {
      setEditError('Species ID must be a positive whole number.');
      return;
    }
    if (!editForm.caption.trim()) {
      setEditError('Caption is required.');
      return;
    }
    if (editForm.sourceUrl.trim() && !isSafeHttpUrl(editForm.sourceUrl.trim())) {
      setEditError('Source URL must start with http:// or https://.');
      return;
    }

    setSaving(true);
    setEditError('');

    try {
      await updateMediaRecord(editingRecord.id, {
        species_id: speciesIdNum,
        caption: editForm.caption.trim(),
        photographer: editForm.photographer.trim() || null,
        license: editForm.license.trim() || null,
        source_url: editForm.sourceUrl.trim() || null,
      });
      await loadRecords();
      closeEditModal();
    } catch (error) {
      setEditError(error instanceof Error ? error.message : 'Failed to update record.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <WorkspaceShell active="media" breadcrumb="Media Asset Registry">
      <main className="admin-content-page">
        <div className="library-heading">
          <div>
            <p className="eyebrow">Asset Governance</p>
            <h1>Media Asset Registry</h1>
            <p className="page-intro">
              Ingest species imagery and field videos, audit attribution metadata, and manage video poster thumbnails.
            </p>
          </div>
          {authenticated && (
            <span className="connection-badge">
              <span /> Authorized Team Session
            </span>
          )}
        </div>

        {authenticated && (
          <div className="admin-stats" aria-label="Media collection summary">
            <div>
              <strong>{records.length}</strong>
              <span>Total Records</span>
            </div>
            <div>
              <strong>{new Set(records.map((record) => record.species_id)).size}</strong>
              <span>Documented Species</span>
            </div>
            <div>
              <strong>{records.filter((record) => record.media_type === 'image').length}</strong>
              <span>Images</span>
            </div>
            <div>
              <strong>{records.filter((record) => record.media_type === 'video').length}</strong>
              <span>Videos</span>
            </div>
          </div>
        )}

        {authenticated === null && (
          <div className="auth-loading">
            <Spinner size="small" /> Verifying team session…
          </div>
        )}

        {authenticated === false && (
          <Card className="auth-card" appearance="outline">
            <div className="auth-icon">
              <PersonRegular aria-hidden="true" />
            </div>
            <h2>Administrator Sign-In Required</h2>
            <p>The media asset registry is restricted to Administrators. Sign in with an Administrator account to upload or edit records.</p>
            {authError && <p className="inline-error">{authError}</p>}
            <Button as="a" href={signInUrlFor('/admin/media')} appearance="primary" size="large">
              Sign in as Administrator
            </Button>
          </Card>
        )}

        {authenticated && (
          <>
            <section className="upload-section" id="upload-panel" aria-labelledby="upload-heading">
              <div className="section-heading compact">
                <div>
                  <p className="eyebrow">Batch Ingestion</p>
                  <h2 id="upload-heading">Add Media Assets</h2>
                </div>
                <span className="file-count">{pendingCount} queued</span>
              </div>
              <div
                className={isDragging ? 'dropzone dragging' : 'dropzone'}
                onDragOver={(event) => {
                  event.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
              >
                <div className="dropzone-icon">
                  <ArrowUploadRegular aria-hidden="true" />
                </div>
                <h3>Drop images or videos here</h3>
                <p>Supports JPG, PNG, WEBP, GIF, MP4, MOV, and WEBM (up to 20 files per batch).</p>
                <Button appearance="secondary" onClick={() => fileInput.current?.click()}>
                  Browse Files
                </Button>
                <input
                  ref={fileInput}
                  className="visually-hidden"
                  type="file"
                  multiple
                  accept="image/*,video/*"
                  onChange={(event) => {
                    if (event.currentTarget.files) addFiles(event.currentTarget.files);
                    event.currentTarget.value = '';
                  }}
                  aria-label="Choose image and video files"
                />
              </div>

              {items.length > 0 && (
                <div className="queue">
                  <div className="queue-heading">
                    <h3>
                      Upload Queue <span>{items.length}</span>
                    </h3>
                    <Button appearance="subtle" disabled={uploading} onClick={() => setItems([])}>
                      Clear All
                    </Button>
                  </div>
                  <div className="file-list">
                    {items.map((item) => (
                      <article className="file-item" key={item.id}>
                        <div className="file-icon">
                          {item.file.type.startsWith('video/') ? <VideoRegular /> : <ImageRegular />}
                        </div>
                        <div className="file-primary">
                          <strong title={item.file.name}>{item.file.name}</strong>
                          <span>
                            {formatBytes(item.file.size)} · {item.file.type.startsWith('video/') ? 'Video' : 'Image'}
                          </span>
                          {item.status === 'uploading' && <ProgressBar thickness="medium" />}
                          {item.status === 'failed' && (
                            <span className="file-error">
                              <ErrorCircleRegular /> {item.error}
                            </span>
                          )}
                          {item.status === 'uploaded' && (
                            <span className="file-success">
                              <CheckmarkCircleRegular /> Committed to registry
                            </span>
                          )}
                        </div>
                        <div className="file-fields">
                          <Field label="Species ID" size="small">
                            <Input
                              value={item.speciesId}
                              inputMode="numeric"
                              disabled={uploading || item.status === 'uploaded'}
                              onChange={(_, data) => updateItem(item.id, 'speciesId', data.value)}
                            />
                          </Field>
                          <Field label="Caption" size="small" required>
                            <Input
                              value={item.caption}
                              disabled={uploading || item.status === 'uploaded'}
                              onChange={(_, data) => updateItem(item.id, 'caption', data.value)}
                            />
                          </Field>
                          <Field label="Photographer" size="small">
                            <Input
                              value={item.photographer}
                              disabled={uploading || item.status === 'uploaded'}
                              onChange={(_, data) => updateItem(item.id, 'photographer', data.value)}
                            />
                          </Field>
                          <Field label="License" size="small">
                            <Input
                              value={item.license}
                              disabled={uploading || item.status === 'uploaded'}
                              onChange={(_, data) => updateItem(item.id, 'license', data.value)}
                            />
                          </Field>
                          <Field label="Source URL" size="small">
                            <Input
                              type="url"
                              value={item.sourceUrl}
                              disabled={uploading || item.status === 'uploaded'}
                              onChange={(_, data) => updateItem(item.id, 'sourceUrl', data.value)}
                            />
                          </Field>
                        </div>
                        <Button
                          appearance="subtle"
                          icon={<DeleteRegular />}
                          aria-label={`Remove ${item.file.name}`}
                          disabled={uploading || item.status === 'uploaded'}
                          onClick={() => removeItem(item.id)}
                        />
                      </article>
                    ))}
                  </div>
                </div>
              )}

              {uploadError && (
                <MessageBar intent="error">
                  <MessageBarBody>{uploadError}</MessageBarBody>
                </MessageBar>
              )}
              {notice && (
                <MessageBar intent="success">
                  <MessageBarBody>{notice}</MessageBarBody>
                </MessageBar>
              )}
              <div className="upload-actions">
                <p>Assets are stored in Cloudinary CDN and indexed transactionally in PostgreSQL.</p>
                <Button
                  appearance="primary"
                  icon={uploading ? <Spinner size="tiny" /> : <ArrowUploadRegular />}
                  disabled={uploading || pendingCount === 0}
                  onClick={() => void uploadFiles()}
                >
                  {uploading
                    ? 'Uploading Batch…'
                    : `Upload ${pendingCount || ''} Selected File${pendingCount === 1 ? '' : 's'}`}
                </Button>
              </div>
            </section>

            <section className="records-section" aria-labelledby="records-heading">
              <div className="section-heading compact">
                <div>
                  <p className="eyebrow">Database Records</p>
                  <h2 id="records-heading">Registered Assets</h2>
                </div>
                <div className="catalog-actions">
                  <span className="results-counter">
                    {filteredRecords.length} of {records.length} shown
                  </span>
                  <Button appearance="secondary" disabled={recordsLoading} onClick={() => void loadRecords()}>
                    {recordsLoading ? <Spinner size="tiny" /> : 'Refresh'}
                  </Button>
                </div>
              </div>

              <div className="featured-tools admin-table-tools">
                <div className="search-input-wrap">
                  <Icon name="search" />
                  <Input
                    className="featured-search"
                    value={tableSearch}
                    placeholder="Search records by species, caption, photographer, or ID…"
                    aria-label="Search media records"
                    onChange={(_, data) => setTableSearch(data.value)}
                  />
                </div>
                <div className="media-filter" role="group" aria-label="Filter registry by media type">
                  {(['all', 'image', 'video'] as const).map((filter) => (
                    <button
                      type="button"
                      key={filter}
                      className={tableFilter === filter ? 'active' : ''}
                      aria-pressed={tableFilter === filter}
                      onClick={() => setTableFilter(filter)}
                    >
                      {filter === 'all' ? 'All' : filter === 'image' ? 'Images' : 'Videos'}
                    </button>
                  ))}
                </div>
              </div>

              {thumbnailError && (
                <MessageBar intent="error">
                  <MessageBarBody>{thumbnailError}</MessageBarBody>
                </MessageBar>
              )}

              {recordsError && (
                <MessageBar intent="error">
                  <MessageBarBody>
                    <div className="error-row">
                      <span>{recordsError}</span>
                      <Button appearance="secondary" onClick={() => void loadRecords()}>
                        Retry
                      </Button>
                    </div>
                  </MessageBarBody>
                </MessageBar>
              )}
              {recordsLoading && (
                <div className="loading-records">
                  <Spinner label="Loading media records" /> Loading asset registry…
                </div>
              )}
              {!recordsLoading && !recordsError && filteredRecords.length === 0 && (
                <Card className="empty-state" appearance="outline">
                  <ImageRegular aria-hidden="true" />
                  <h3>{records.length === 0 ? 'No media records yet' : 'No matching records'}</h3>
                  <p>
                    {records.length === 0
                      ? 'Upload your first species images or videos using the batch uploader above.'
                      : 'Clear or adjust your table search filters.'}
                  </p>
                  {records.length === 0 ? (
                    <Button appearance="secondary" onClick={() => fileInput.current?.click()}>
                      Choose Files
                    </Button>
                  ) : (
                    <Button
                      appearance="secondary"
                      onClick={() => {
                        setTableSearch('');
                        setTableFilter('all');
                      }}
                    >
                      Reset Filters
                    </Button>
                  )}
                </Card>
              )}
              {!recordsLoading && !recordsError && filteredRecords.length > 0 && (
                <div className="records-table-wrap">
                  <table className="fui-Table" aria-label="Media library records">
                    <thead className="fui-TableHeader">
                      <tr>
                        <th className="fui-TableHeaderCell">Species</th>
                        <th className="fui-TableHeaderCell">Asset Preview</th>
                        <th className="fui-TableHeaderCell">Caption</th>
                        <th className="fui-TableHeaderCell">Governance</th>
                        <th className="fui-TableHeaderCell">Source</th>
                        <th className="fui-TableHeaderCell">Poster</th>
                        <th className="fui-TableHeaderCell">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="fui-TableBody">
                      {filteredRecords.map((record) => {
                        const isAttributed = Boolean(record.photographer?.trim() || record.license?.trim());
                        return (
                          <tr className="fui-TableRow" key={record.id}>
                            <td className="fui-TableCell">
                              <div className="table-species-cell">
                                <strong>{record.common_name_en?.trim() || `Species #${record.species_id}`}</strong>
                                {record.scientific_name && <em>{record.scientific_name}</em>}
                                <span className="table-id-meta">
                                  REC-{String(record.id).padStart(4, '0')} · Species #{record.species_id}
                                </span>
                              </div>
                            </td>
                            <td className="fui-TableCell">
                              {record.media_type === 'video' ? (
                                <video
                                  className="media-table-preview"
                                  src={record.file_url}
                                  poster={record.thumbnail_url || undefined}
                                  controls
                                  preload="metadata"
                                  muted
                                />
                              ) : (
                                <a
                                  className="media-link"
                                  href={record.file_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  <img
                                    className="media-table-preview"
                                    src={record.file_url}
                                    alt={record.caption || 'Media image'}
                                    loading="lazy"
                                  />
                                </a>
                              )}
                              <a
                                className="media-link media-link-secondary"
                                href={record.file_url}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                {record.media_type === 'video' ? <VideoRegular /> : <ImageRegular />}
                                Open {record.media_type}
                              </a>
                            </td>
                            <td className="fui-TableCell">{record.caption}</td>
                            <td className="fui-TableCell">
                              <div className="table-attribution-cell">
                                <span className={isAttributed ? 'gov-pill ok' : 'gov-pill pending'}>
                                  {isAttributed ? 'Attributed' : 'Pending'}
                                </span>
                                <span>{record.photographer || 'No photographer'}</span>
                                <small>{record.license || 'No license'}</small>
                              </div>
                            </td>
                            <td className="fui-TableCell">
                              {isSafeHttpUrl(record.source_url) ? (
                                <a
                                  className="text-link"
                                  href={record.source_url ?? undefined}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  Citation ↗
                                </a>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="fui-TableCell">
                              {record.media_type === 'video' ? (
                                record.thumbnail_url ? (
                                  <img
                                    src={record.thumbnail_url}
                                    alt={`Thumbnail for ${record.caption}`}
                                    className="thumbnail-mini-preview"
                                  />
                                ) : (
                                  <Button
                                    appearance="subtle"
                                    size="small"
                                    disabled={thumbnailBusyId === record.id}
                                    onClick={() => handleThumbnailUpload(record.id)}
                                  >
                                    {thumbnailBusyId === record.id ? 'Uploading…' : 'Add Poster'}
                                  </Button>
                                )
                              ) : (
                                <span>—</span>
                              )}
                            </td>
                            <td className="fui-TableCell">
                              <div className="table-action-buttons">
                                <Button appearance="secondary" size="small" onClick={() => openEditModal(record)}>
                                  Edit
                                </Button>
                                <Button
                                  appearance="subtle"
                                  size="small"
                                  icon={<Icon name="copy" />}
                                  onClick={() => void copyRecordUrl(record)}
                                >
                                  {copiedId === record.id ? 'Copied' : 'Copy URL'}
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </main>

      {editingRecord && (
        <div className="modal-overlay" onClick={() => !saving && closeEditModal()}>
          <Card
            className="edit-modal"
            appearance="outline"
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-modal-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="edit-modal-title">Edit Media Record #{editingRecord.id}</h2>
            {editError && (
              <MessageBar intent="error">
                <MessageBarBody>{editError}</MessageBarBody>
              </MessageBar>
            )}
            <Field label="Species ID" required>
              <Input
                value={editForm.speciesId}
                inputMode="numeric"
                disabled={saving}
                onChange={(_, data) => setEditForm({ ...editForm, speciesId: data.value })}
              />
            </Field>
            <Field label="Caption" required>
              <Input
                value={editForm.caption}
                disabled={saving}
                onChange={(_, data) => setEditForm({ ...editForm, caption: data.value })}
              />
            </Field>
            <Field label="Photographer">
              <Input
                value={editForm.photographer}
                disabled={saving}
                onChange={(_, data) => setEditForm({ ...editForm, photographer: data.value })}
              />
            </Field>
            <Field label="License">
              <Input
                value={editForm.license}
                disabled={saving}
                onChange={(_, data) => setEditForm({ ...editForm, license: data.value })}
              />
            </Field>
            <Field label="Source URL">
              <Input
                type="url"
                value={editForm.sourceUrl}
                disabled={saving}
                onChange={(_, data) => setEditForm({ ...editForm, sourceUrl: data.value })}
              />
            </Field>
            <div className="modal-actions">
              <Button appearance="secondary" disabled={saving} onClick={closeEditModal}>
                Cancel
              </Button>
              <Button
                appearance="primary"
                disabled={saving}
                icon={saving ? <Spinner size="tiny" /> : undefined}
                onClick={() => void saveEdit()}
              >
                {saving ? 'Saving…' : 'Save Changes'}
              </Button>
            </div>
          </Card>
        </div>
      )}
    </WorkspaceShell>
  );
}
