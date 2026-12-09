import { useMemo, useState } from 'react';
import { AlertTriangle, Check, ClipboardList, FileText, Search, Store } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import Header from '../components/layout/Header';
import PageShell from '../components/layout/PageShell';
import Button from '../components/ui/Button';
import { useOrder, mapBackendJobStatus } from '../context/OrderContext';
import { getBackendPrintJob, isApiConfigured } from '../services/apiService';
import { mockStatusOrders } from '../data/statusData';

const statusSteps = [
  { key: 'submitted', label: 'Submitted', description: 'Your print request has been received.' },
  { key: 'processing', label: 'Processing', description: 'Your files are being prepared.' },
  { key: 'printing', label: 'Printing', description: 'Your print job is currently being printed.' },
  { key: 'ready', label: 'Ready for Collection', description: 'Your prints are ready for collection.' },
  { key: 'completed', label: 'Completed', description: 'Your order has been completed.' },
];

function normalize(value) {
  return value.trim().toUpperCase();
}

function findLocalStatusOrder(value, currentOrder, orders) {
  const query = normalize(value);
  if (!query) return null;
  const digits = query.replace(/\D/g, '');

  const storedOrder = orders.find((item) => {
    const idMatch = String(item.id || '').toUpperCase() === query;
    const itemDigits = String(item.customer?.phone || '').replace(/\D/g, '');
    const phoneMatch = digits.length >= 10 && itemDigits === digits;
    return idMatch || phoneMatch;
  });

  if (storedOrder) {
    return {
      jobId: storedOrder.id,
      phone: storedOrder.customer?.phone || currentOrder.customer.phone,
      shopName: storedOrder.shop?.name || currentOrder.shop.name,
      shopLocation: storedOrder.shop?.location || currentOrder.shop.location,
      status: storedOrder.status || 'processing',
      files: storedOrder.files?.length || 0,
      pages: storedOrder.pages || 0,
      copies: storedOrder.files?.reduce((sum, file) => sum + (Number(file.copies) || 1), 0) || 0,
      isMock: String(storedOrder.id || '').startsWith('PN-'),
    };
  }

  const mockMatch = mockStatusOrders.find((item) =>
    item.jobId === query || (digits.length >= 10 && item.phone === digits)
  );
  return mockMatch ? { ...mockMatch, isMock: true } : null;
}

export default function StatusPage() {
  const navigate = useNavigate();
  const { order, orders } = useOrder();
  const [query, setQuery] = useState('');
  const [searched, setSearched] = useState(false);
  const [searching, setSearching] = useState(false);
  const [backendResult, setBackendResult] = useState(null);

  const localResult = useMemo(() => findLocalStatusOrder(query, order, orders), [query, order, orders]);

  const handleSearch = async (event) => {
    event.preventDefault();
    const raw = query.trim();
    if (!raw) return;
    setBackendResult(null);
    setSearched(true);

    const lookupId = localResult && !localResult.isMock ? localResult.jobId : (!localResult && /\D/.test(raw) ? raw : null);
    if (!lookupId || !isApiConfigured()) return;

    setSearching(true);
    try {
      const job = await getBackendPrintJob(lookupId);
      if (job?.status || job?.printJobId) {
        const items = Array.isArray(job.items) ? job.items : [];
        setBackendResult({
          jobId: job.printJobId || lookupId,
          phone: localResult?.phone || order.customer.phone,
          shopName: localResult?.shopName || order.shop.name,
          shopLocation: localResult?.shopLocation || order.shop.location,
          status: mapBackendJobStatus(job.status),
          files: localResult?.files ?? items.length,
          pages: localResult?.pages ?? items.reduce((sum, item) => sum + (Number(item.pageCount) || 1), 0),
          copies: localResult?.copies ?? items.reduce((sum, item) => sum + (Number(item.printConfiguration?.copies || item.photoConfiguration?.quantity) || 1), 0),
          fromBackend: true,
        });
      }
    } catch {
      // Keep localResult if found; otherwise show "No order found".
    } finally {
      setSearching(false);
    }
  };

  const activeResult = searched ? (backendResult || localResult) : null;
  const activeIndex = activeResult
    ? Math.max(0, statusSteps.findIndex((step) => step.key === activeResult.status))
    : -1;

  return (
    <>
      <Header showBack onBack={() => navigate('/')} />
      <PageShell className="status-page">
        <div className="page-intro compact">
          <span className="step-label">ORDER STATUS</span>
          <h1>Check your print status</h1>
          <p>Enter your order ID or mobile number to see the latest status.</p>
        </div>

        <form className="status-search-card" onSubmit={handleSearch}>
          <label htmlFor="status-query">Order ID or mobile number</label>
          <div className="status-search-row">
            <div className="status-input-wrap">
              <Search size={18} />
              <input
                id="status-query"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setSearched(false);
                  setBackendResult(null);
                }}
                placeholder="PN-10482 or 98765 43210"
                autoComplete="off"
              />
            </div>
            <Button type="submit" disabled={!query.trim() || searching}>{searching ? 'Checking…' : 'Check'}</Button>
          </div>
          <span className="status-search-hint">Use the mobile number you entered while placing the order.</span>
        </form>

        {searched && !searching && !activeResult && (
          <div className="status-not-found" role="alert">
            <div className="status-not-found-icon"><Search size={18} /></div>
            <div>
              <strong>No order found</strong>
              <p>Check the order ID or mobile number and try again.</p>
            </div>
          </div>
        )}

        {activeResult && (
          <section className="status-result" aria-live="polite">
            <div className="status-result-head">
              <div>
                <span className="eyebrow">PRINT JOB</span>
                <h2>{activeResult.jobId}</h2>
              </div>
              <div className={`status-pill status-${activeResult.status}`}>
                {activeResult.status === 'action_required' ? 'Action required' : activeResult.status === 'cancelled' ? 'Cancelled' : statusSteps[activeIndex]?.label || 'Processing'}
              </div>
            </div>

            <div className="status-shop-row">
              <Store size={19} />
              <div><strong>{activeResult.shopName}</strong><span>{activeResult.shopLocation}</span></div>
            </div>

            {['action_required','cancelled'].includes(activeResult.status) ? <div className="status-alert-state"><AlertTriangle size={18}/><div><strong>{activeResult.status === 'action_required' ? 'Action required' : 'Order cancelled'}</strong><p>{activeResult.status === 'action_required' ? 'Please contact the shop for the next step.' : 'This print request is no longer active.'}</p></div></div> : <div className="status-timeline">
              {statusSteps.map((step, index) => {
                const done = index < activeIndex;
                const current = index === activeIndex;
                return (
                  <div className={`status-step ${done ? 'done' : ''} ${current ? 'current' : ''}`} key={step.key}>
                    <div className="status-step-marker">{done || current ? <Check size={14} /> : index + 1}</div>
                    <div className="status-step-copy">
                      <strong>{step.label}</strong>
                      <span>{current ? 'Current status' : step.description}</span>
                    </div>
                    {index < statusSteps.length - 1 && <div className={`status-step-line ${index < activeIndex ? 'done' : ''}`} />}
                  </div>
                );
              })}
            </div>}

            <div className="status-summary-grid">
              <div><span>Files</span><strong>{activeResult.files}</strong></div>
              <div><span>Pages</span><strong>{activeResult.pages}</strong></div>
              <div><span>Copies</span><strong>{activeResult.copies}</strong></div>
            </div>

            <div className="status-help">
              <FileText size={17} />
              <p>{activeResult.status === 'action_required' ? 'The shop needs your attention before printing can continue.' : activeResult.status === 'cancelled' ? 'This print request is no longer active.' : statusSteps[activeIndex]?.description}</p>
            </div>
          </section>
        )}

        {activeResult && !activeResult.isMock && (
          <button className="status-back-home" type="button" onClick={() => navigate(`/tracking/${encodeURIComponent(activeResult.jobId)}`)}>
            Open live tracking page
          </button>
        )}

        <button className="status-back-home" type="button" onClick={() => navigate('/')}>
          <ClipboardList size={16} /> Start a new print order
        </button>
      </PageShell>
    </>
  );
}
