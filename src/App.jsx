import React, { useState, useMemo } from "react";

function parseRepoLink(raw) {
  const s = raw.trim();
  if (!s) throw new Error("Empty link");

  const sshMatch = s.match(/^git@[^:]+:([^/]+)\/(.+?)(?:\.git)?$/);
  if (sshMatch) {
    return { owner: sshMatch[1], repo: sshMatch[2].replace(/\.git$/, "") };
  }

  const withScheme =
    s.startsWith("http://") || s.startsWith("https://") ? s : `https://${s}`;

  let url;
  try {
    url = new URL(withScheme);
  } catch {
    throw new Error("Invalid URL");
  }

  const parts = url.pathname.split("/").filter(Boolean);
  if (parts.length < 2) throw new Error("Not a repository URL");

  const owner = parts[0];
  let repo = parts[1].replace(/\.git$/, "");
  return { owner, repo };
}

// 🔹 Helper: calculate average dynamically
function calculateAvg(dates, filterDays) {
  if (!dates || dates.length === 0) return "0.00";
  const sinceDate = new Date();
  sinceDate.setDate(sinceDate.getDate() - filterDays);

  const filtered = dates.filter((d) => new Date(d) >= sinceDate);
  return (filtered.length / filterDays).toFixed(2);
}

export default function App() {
  const [repoLinks, setRepoLinks] = useState("");
  const [data, setData] = useState(() => {
    const saved = localStorage.getItem("repos");
    return saved ? JSON.parse(saved) : [];
  });
  const [loading, setLoading] = useState(false);
  const [globalError, setGlobalError] = useState("");
  const [filterDays, setFilterDays] = useState(7);
  const [threshold, setThreshold] = useState("");
  const [filteredRepos, setFilteredRepos] = useState(null);

  const token = import.meta.env.VITE_GH_TOKEN || null;

  const fetchForLink = async (repoLink) => {
    try {
      const { owner, repo } = parseRepoLink(repoLink);
      const headers = token ? { Authorization: `Bearer ${token}` } : undefined;

      const repoRes = await fetch(
        `https://api.github.com/repos/${owner}/${repo}`,
        { headers }
      );
      if (!repoRes.ok) {
        const j = await repoRes.json().catch(() => null);
        return {
          repo: `${owner}/${repo}`,
          repoLink,
          commits: "Error",
          commitDates: [],
          error: j?.message || repoRes.statusText,
        };
      }
      const repoJson = await repoRes.json();
      const username = repoJson.owner?.login || owner;
      const defaultBranch = repoJson.default_branch || "main";

      // Total commits
      const commitRes = await fetch(
        `https://api.github.com/repos/${owner}/${repo}/commits?per_page=1&sha=${defaultBranch}`,
        { headers }
      );
      let commitsCount = "Unknown";
      if (commitRes.ok) {
        const linkHeader = commitRes.headers.get("Link");
        if (linkHeader) {
          const lastMatch = linkHeader.match(/page=(\d+)>;\s*rel="last"/);
          if (lastMatch) {
            commitsCount = parseInt(lastMatch[1], 10);
          }
        } else {
          const body = await commitRes.json().catch(() => null);
          commitsCount = Array.isArray(body) ? body.length : "Unknown";
        }
      }

      // Recent commits (store dates for dynamic avg)
      const sinceDate = new Date();
      sinceDate.setDate(sinceDate.getDate() - 30);
      const since = sinceDate.toISOString();

      let commitDates = [];
      let page = 1;
      while (true) {
        const res = await fetch(
          `https://api.github.com/repos/${owner}/${repo}/commits?sha=${defaultBranch}&since=${since}&per_page=100&page=${page}`,
          { headers }
        );
        if (!res.ok) break;
        const batch = await res.json();
        if (!Array.isArray(batch) || batch.length === 0) break;
        commitDates = [...commitDates, ...batch.map((c) => c.commit.author.date)];
        if (batch.length < 100) break;
        page++;
      }

      return {
        repo: `${owner}/${repo}`,
        repoLink,
        commits: commitsCount,
        username,
        commitDates,
      };
    } catch (err) {
      return {
        repo: "Invalid URL",
        repoLink,
        commits: "Error",
        commitDates: [],
        error: err.message,
      };
    }
  };

  const fetchCommits = async () => {
    setGlobalError("");
    if (!repoLinks.trim()) {
      setGlobalError("Please paste at least one GitHub repo link (one per line).");
      return;
    }

    const linksArray = repoLinks
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    setLoading(true);
    try {
      const results = await Promise.all(linksArray.map((l) => fetchForLink(l)));
      const updatedData = [...data, ...results];
      setData(updatedData);
      localStorage.setItem("repos", JSON.stringify(updatedData));
      setRepoLinks("");
    } catch (err) {
      setGlobalError(err.message || "Unexpected error");
    } finally {
      setLoading(false);
    }
  };

  const deleteRepo = (index) => {
    const updatedData = data.filter((_, i) => i !== index);
    setData(updatedData);
    localStorage.setItem("repos", JSON.stringify(updatedData));
  };

  const clearAll = () => {
    setData([]);
    setFilteredRepos(null);
    localStorage.removeItem("repos");
  };

  const globalAvg = useMemo(() => {
    const valid = data
      .map((d) => calculateAvg(d.commitDates, filterDays))
      .map(parseFloat)
      .filter((n) => !isNaN(n));
    if (valid.length === 0) return "N/A";
    const sum = valid.reduce((a, b) => a + b, 0);
    return (sum / valid.length).toFixed(2);
  }, [data, filterDays]);

  const applyThresholdFilter = () => {
    const t = parseFloat(threshold);
    if (isNaN(t)) return;
    const filtered = data.filter(
      (d) => parseFloat(calculateAvg(d.commitDates, filterDays)) < t
    );
    setFilteredRepos(filtered);
  };

  const displayData = filteredRepos || data;

  return (
    <div className="container py-5">
      <div className="card shadow-lg border-0 rounded-4 p-4">
        <h1 className="text-center text-primary fw-bold mb-4">
          GitHub Repo Commit Tracker
        </h1>

        <div className="alert alert-info text-center fw-semibold">
          🌍 Global Avg Commits (last {filterDays} days): {globalAvg}
        </div>

        <textarea
          className="form-control mb-3"
          rows="5"
          placeholder="Paste multiple GitHub repo links here (one per line)."
          value={repoLinks}
          onChange={(e) => setRepoLinks(e.target.value)}
        />

        <div className="d-flex gap-2 mb-3">
          <button
            onClick={fetchCommits}
            disabled={loading}
            className="btn btn-primary"
          >
            {loading ? "⏳ Fetching..." : "🔍 Fetch Commits"}
          </button>
          <button
            onClick={clearAll}
            disabled={loading || data.length === 0}
            className="btn btn-outline-danger"
          >
            Clear All
          </button>
        </div>

        {/* Filters */}
        <div className="mb-3 d-flex gap-2 align-items-end">
          <div>
            <label className="form-label fw-bold">Filter Days:</label>
            <select
              className="form-select"
              value={filterDays}
              onChange={(e) => setFilterDays(Number(e.target.value))}
            >
              <option value={7}>Last 7 days</option>
              <option value={14}>Last 14 days</option>
              <option value={30}>Last 30 days</option>
            </select>
          </div>

          <div>
            <label className="form-label fw-bold">Avg Commits {"<"} Threshold:</label>
            <input
              type="number"
              className="form-control"
              value={threshold}
              onChange={(e) => setThreshold(e.target.value)}
              placeholder="Enter threshold"
            />
          </div>

          <button
            className="btn btn-warning mt-2"
            onClick={applyThresholdFilter}
          >
            Apply Filter
          </button>
          <button
            className="btn btn-outline-secondary mt-2"
            onClick={() => setFilteredRepos(null)}
          >
            Clear Filter
          </button>
        </div>

        {globalError && <p className="text-danger">{globalError}</p>}

        <h2 className="h5 fw-bold mt-4 mb-3">📂 Stored Repositories</h2>

        {displayData.length === 0 ? (
          <p className="text-muted text-center fst-italic">
            No repositories to display.
          </p>
        ) : (
          <div className="row g-4">
            {displayData.map((item, idx) => (
              <div key={idx} className="col-md-6">
                <div className="card h-100 shadow-sm border-0">
                  <div className="card-body">
                    <h3 className="h6 fw-bold text-primary mb-2">
                      📦 {item.repo}
                    </h3>

                    {item.username && (
                      <p className="mb-1">
                        👤 Owner: <span className="fw-semibold">{item.username}</span>
                      </p>
                    )}

                    <p className="mb-1 text-truncate">
                      🔗{" "}
                      <a
                        href={item.repoLink}
                        target="_blank"
                        rel="noreferrer"
                        className="link-primary"
                      >
                        {item.repoLink}
                      </a>
                    </p>

                    <p className="fw-semibold text-success mb-1">
                      📊 Commits: {item.commits}
                    </p>

                    <p className="fw-semibold text-info mb-2">
                      📈 Avg Commits (last {filterDays} days):{" "}
                      {calculateAvg(item.commitDates, filterDays)}
                    </p>

                    {item.error && (
                      <p className="text-danger small">Error: {item.error}</p>
                    )}

                    <button
                      onClick={() => deleteRepo(idx)}
                      className="btn btn-sm btn-danger mt-2"
                    >
                      🗑️ Delete
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
