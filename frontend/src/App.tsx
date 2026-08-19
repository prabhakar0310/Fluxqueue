import { useState, useEffect } from 'react'
import { Activity, LayoutGrid, CheckCircle2, XCircle, RotateCcw, AlertTriangle, RefreshCw, Trash2 } from 'lucide-react'
import './index.css'

// Mock data to simulate API responses for the dashboard
// In a real app, this would be fetched from the Express API
const MOCK_JOBS = [
  { id: 'job_8f73b1a', queue: 'email-sending', state: 'LEASED', priority: 10, retries: 0 },
  { id: 'job_4c99e2f', queue: 'image-processing', state: 'QUEUED', priority: 5, retries: 0 },
  { id: 'job_2a11d8c', queue: 'data-sync', state: 'SUCCEEDED', priority: 0, retries: 0 },
  { id: 'job_9e44f5b', queue: 'email-sending', state: 'DEAD_LETTERED', priority: 10, retries: 3 },
  { id: 'job_6d22c1a', queue: 'report-gen', state: 'RETRY_SCHEDULED', priority: 0, retries: 1 },
];

const MOCK_STATS = {
  queued: 12,
  leased: 3,
  succeeded: 842,
  failed: 4,
  dead: 1
};

function App() {
  const [jobs, setJobs] = useState(MOCK_JOBS);
  const [stats, setStats] = useState(MOCK_STATS);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const refreshData = () => {
    setIsRefreshing(true);
    // Simulate network delay
    setTimeout(() => {
      setIsRefreshing(false);
    }, 600);
  };

  const handleRedrive = (id: string) => {
    setJobs(jobs.map(j => j.id === id ? { ...j, state: 'QUEUED', retries: 0 } : j));
    setStats(s => ({ ...s, dead: s.dead - 1, queued: s.queued + 1 }));
  };

  const getStatusIcon = (state: string) => {
    switch (state) {
      case 'QUEUED': return <LayoutGrid size={14} />;
      case 'LEASED': return <Activity size={14} className="animate-pulse" />;
      case 'SUCCEEDED': return <CheckCircle2 size={14} />;
      case 'RETRY_SCHEDULED': return <RotateCcw size={14} />;
      case 'DEAD_LETTERED': return <AlertTriangle size={14} />;
      default: return null;
    }
  };

  return (
    <div className="app-container">
      <header className="header">
        <div className="brand">
          <Activity size={28} />
          FluxQueue
        </div>
        <button className="btn btn-primary" onClick={refreshData}>
          <RefreshCw size={16} className={isRefreshing ? 'animate-spin' : ''} />
          {isRefreshing ? 'Syncing...' : 'Refresh'}
        </button>
      </header>

      <main>
        <div className="stats-grid">
          <div className="stat-card">
            <span className="stat-title">Queued Jobs</span>
            <span className="stat-value" style={{ color: 'hsl(var(--status-queued))' }}>{stats.queued}</span>
          </div>
          <div className="stat-card">
            <span className="stat-title">Currently Leased</span>
            <span className="stat-value" style={{ color: 'hsl(var(--status-leased))' }}>{stats.leased}</span>
          </div>
          <div className="stat-card">
            <span className="stat-title">Succeeded (24h)</span>
            <span className="stat-value" style={{ color: 'hsl(var(--status-succeeded))' }}>{stats.succeeded}</span>
          </div>
          <div className="stat-card">
            <span className="stat-title">Dead-Lettered</span>
            <span className="stat-value" style={{ color: 'hsl(var(--status-dead))' }}>{stats.dead}</span>
          </div>
        </div>

        <section>
          <div className="section-header">
            <h2>Recent Jobs</h2>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button className="btn">All Queues</button>
              <button className="btn">Filter Status</button>
            </div>
          </div>
          
          <div className="job-list">
            {jobs.length === 0 ? (
              <div className="empty-state">
                <LayoutGrid size={48} />
                <h3>No jobs found</h3>
                <p>The queue is currently empty.</p>
              </div>
            ) : (
              jobs.map(job => (
                <div key={job.id} className="job-item">
                  <div className="job-id">{job.id}</div>
                  <div className="job-queue">{job.queue}</div>
                  <div>Priority: {job.priority}</div>
                  <div>
                    <span className={`status-badge ${job.state.toLowerCase()}`}>
                      {getStatusIcon(job.state)}
                      <span style={{ marginLeft: '4px' }}>{job.state.replace('_', ' ')}</span>
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                    {job.state === 'DEAD_LETTERED' && (
                      <button 
                        className="btn btn-icon" 
                        title="Redrive Job"
                        onClick={() => handleRedrive(job.id)}
                      >
                        <RotateCcw size={16} />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </main>
    </div>
  )
}

export default App
