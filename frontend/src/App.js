import React, { useEffect, useState, useCallback } from 'react';
import './App.css';

const API_BASE = process.env.REACT_APP_API_URL || '';

function TrashIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0-1 14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2L4 6h16Z" />
    </svg>
  );
}

const STATUS_LABEL = { ok: 'In stock', low: 'Low stock', out: 'Out of stock' };

function App() {
  const [items, setItems] = useState([]);
  const [stats, setStats] = useState(null);
  const [categories, setCategories] = useState([]);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [location, setLocation] = useState('');
  const [quantity, setQuantity] = useState('');

  const [search, setSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState('');

  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const fetchItems = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (filterCategory) params.set('category', filterCategory);
      const res = await fetch(`${API_BASE}/api/items?${params.toString()}`);
      if (!res.ok) throw new Error('Failed to load items');
      const data = await res.json();
      setItems(data);
      setError('');
    } catch (err) {
      setError('Could not reach the API tier: ' + err.message);
    } finally {
      setLoading(false);
    }
  }, [search, filterCategory]);

  const fetchStats = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/items/stats`);
      if (res.ok) setStats(await res.json());
    } catch {
      // stats are non-critical, fail silently
    }
  }, []);

  const fetchCategories = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/categories`);
      if (res.ok) setCategories(await res.json());
    } catch {
      // non-critical
    }
  }, []);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  useEffect(() => {
    fetchStats();
    fetchCategories();
  }, [fetchStats, fetchCategories]);

  const refreshAll = async () => {
    await Promise.all([fetchItems(), fetchStats(), fetchCategories()]);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/api/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          description,
          category: category || 'Uncategorized',
          location,
          quantity: quantity === '' ? 0 : Number(quantity)
        })
      });
      if (!res.ok) throw new Error('Failed to create record');
      setName('');
      setDescription('');
      setCategory('');
      setLocation('');
      setQuantity('');
      await refreshAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await fetch(`${API_BASE}/api/items/${id}`, { method: 'DELETE' });
      await refreshAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleQtyChange = async (id, delta) => {
    try {
      const res = await fetch(`${API_BASE}/api/items/${id}/quantity`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ delta })
      });
      if (!res.ok) throw new Error('Failed to update quantity');
      const updated = await res.json();
      setItems((prev) => prev.map((it) => (it.id === updated.id ? { ...it, ...updated, status: it.status } : it)));
      fetchStats();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">3T</div>
          <div>
            <div className="brand-name">Inventory Tracker</div>
            <div className="brand-sub">react · express · postgres</div>
          </div>
        </div>
        <div className="cluster-strip">
          <div className="cluster-node"><span className="dot" />master</div>
          <div className="cluster-node"><span className="dot" />worker-1</div>
          <div className="cluster-node"><span className="dot" />worker-2</div>
        </div>
      </header>

      <section className="hero">
        <div className="eyebrow">Team inventory / 3-node cluster</div>
        <h1>Know what you have, before you run out.</h1>
        <p>
          Track stock levels across your team. Every change writes through the API tier to
          Postgres, replicated across pods on two worker nodes.
        </p>
      </section>

      <main className="content" style={{ display: 'block', maxWidth: 1080, margin: '0 auto', padding: '0 32px 64px' }}>
        {stats && (
          <div className="stats-row">
            <div className="stat-card">
              <div className="stat-label">Total items</div>
              <div className="stat-value">{stats.total_items}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Total units</div>
              <div className="stat-value">{stats.total_units}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Low stock</div>
              <div className="stat-value warn">{stats.low_stock}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Out of stock</div>
              <div className="stat-value danger">{stats.out_of_stock}</div>
            </div>
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '360px 1fr', gap: 24 }}>
          <div className="panel">
            <h2 className="panel-title">Add item</h2>
            <p className="panel-desc">Written directly to the data tier on submit.</p>

            {error && <div className="error-banner">{error}</div>}

            <form onSubmit={handleSubmit}>
              <div className="field">
                <label className="field-label" htmlFor="name">Name</label>
                <input id="name" className="input" placeholder="e.g. USB-C cable"
                  value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="category">Category</label>
                <input id="category" className="input" placeholder="e.g. Electronics"
                  value={category} onChange={(e) => setCategory(e.target.value)} />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="location">Location</label>
                <input id="location" className="input" placeholder="e.g. Shelf A3"
                  value={location} onChange={(e) => setLocation(e.target.value)} />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="quantity">Quantity</label>
                <input id="quantity" className="input" type="number" min="0" placeholder="0"
                  value={quantity} onChange={(e) => setQuantity(e.target.value)} />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="description">Notes</label>
                <input id="description" className="input" placeholder="Optional"
                  value={description} onChange={(e) => setDescription(e.target.value)} />
              </div>
              <button type="submit" className="btn-primary" disabled={submitting}>
                {submitting ? 'Saving…' : 'Add item'}
              </button>
            </form>
          </div>

          <div className="panel">
            <div className="records-header">
              <h2 className="panel-title" style={{ marginBottom: 0 }}>Items</h2>
              <span className="records-count">{items.length} shown</span>
            </div>

            <div className="filters-row">
              <input
                className="input"
                placeholder="Search name or notes…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select
                className="select"
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
              >
                <option value="">All categories</option>
                {categories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            {loading ? (
              <>
                <div className="skeleton-row" />
                <div className="skeleton-row" />
                <div className="skeleton-row" />
              </>
            ) : items.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-title">No items found</div>
                <div className="empty-state-sub">Try a different search, or add a new item.</div>
              </div>
            ) : (
              <div>
                {items.map((item) => (
                  <div className="record-row" key={item.id}>
                    <div className="record-main" style={{ flex: 1 }}>
                      <div className="record-name">{item.name}</div>
                      <div className="record-meta">
                        {item.category && <span className="record-tag">{item.category}</span>}
                        {item.location && <span className="record-tag">· {item.location}</span>}
                      </div>
                      {item.description && <div className="record-desc">{item.description}</div>}
                    </div>

                    <span className={`badge ${item.status}`}>{STATUS_LABEL[item.status] || item.status}</span>

                    <div className="qty-control">
                      <button className="qty-btn" onClick={() => handleQtyChange(item.id, -1)} aria-label="Decrease quantity">−</button>
                      <span className="qty-value">{item.quantity}</span>
                      <button className="qty-btn" onClick={() => handleQtyChange(item.id, 1)} aria-label="Increase quantity">+</button>
                    </div>

                    <button className="icon-btn" onClick={() => handleDelete(item.id)} aria-label={`Delete ${item.name}`}>
                      <TrashIcon />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

export default App;
