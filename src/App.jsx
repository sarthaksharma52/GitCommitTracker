import React, { useState } from "react";
import * as XLSX from "xlsx";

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

function calculateAvg(dates, filterDays) {
  if (!dates || dates.length === 0) return "0.00";
  const sinceDate = new Date();
  sinceDate.setDate(sinceDate.getDate() - filterDays);

  const filtered = dates.filter((d) => new Date(d) >= sinceDate);
  return (filtered.length / filterDays).toFixed(2);
}

export default function App() {
  const [names, setNames] = useState("");
  const [rollNumbers, setRollNumbers] = useState("");
  const [classValue, setClassValue] = useState("");
  const [repoLinks, setRepoLinks] = useState("");

  const [data, setData] = useState(() => {
    const saved = localStorage.getItem("repos");
    return saved ? JSON.parse(saved) : [];
  });

  const [loading, setLoading] = useState(false);
  const [globalError, setGlobalError] = useState("");
  const [filterDays, setFilterDays] = useState(7);
  const [avgThreshold, setAvgThreshold] = useState("");
  const [filteredOnly, setFilteredOnly] = useState(false);

  const token = import.meta.env.VITE_GH_TOKEN || null;

  // Fetch repo details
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
          if (lastMatch) commitsCount = parseInt(lastMatch[1], 10);
        } else {
          const body = await commitRes.json().catch(() => null);
          commitsCount = Array.isArray(body) ? body.length : "Unknown";
        }
      }

      // Recent commits (30 days)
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

  // Fetch commits for all repos
  const fetchCommits = async () => {
    setGlobalError("");

    const namesArr = names.split("\n").map((s) => s.trim()).filter(Boolean);
    const rollsArr = rollNumbers.split("\n").map((s) => s.trim()).filter(Boolean);
    const reposArr = repoLinks.split("\n").map((s) => s.trim()).filter(Boolean);

    if (
      namesArr.length === 0 ||
      rollsArr.length === 0 ||
      reposArr.length === 0 ||
      !classValue.trim()
    ) {
      setGlobalError("⚠️ Please fill all fields properly.");
      return;
    }

    if (namesArr.length !== rollsArr.length || namesArr.length !== reposArr.length) {
      setGlobalError("⚠️ Names, Roll Numbers, and Repos count must match.");
      return;
    }

    setLoading(true);
    try {
      const results = await Promise.all(reposArr.map((l) => fetchForLink(l)));

      const combined = results.map((repo, i) => ({
        name: namesArr[i],
        roll: rollsArr[i],
        classValue, // stored for Excel export
        ...repo,
      }));

      const updatedData = [...data, ...combined];
      setData(updatedData);
      localStorage.setItem("repos", JSON.stringify(updatedData));

      setNames("");
      setRollNumbers("");
      setRepoLinks("");
      setClassValue(""); // clear input after storing
    } catch (err) {
      setGlobalError(err.message || "Unexpected error");
    } finally {
      setLoading(false);
    }
  };

  // Export to Excel
  const exportToExcel = () => {
    if (data.length === 0) return;

    const formattedData = data.map((item, idx) => ({
      "S.No": idx + 1,
      "👤 Name": item.name,
      "🆔 Roll No": item.roll,
      "🏫 Class": item.classValue,
      "📦 Repository": item.repo,
      "👤 Owner": item.username ?? "N/A",
      "🔗 Repo Link": item.repoLink,
      "📊 Commits": item.commits,
      [`📈 Avg Commits (last ${filterDays} days)`]: calculateAvg(item.commitDates, filterDays),
    }));

    const worksheet = XLSX.utils.json_to_sheet(formattedData, { origin: "A2" });

    const headers = [
      "S.No",
      "👤 Name",
      "🆔 Roll No",
      "🏫 Class",
      "📦 Repository",
      "👤 Owner",
      "🔗 Repo Link",
      "📊 Commits",
      `📈 Avg Commits (last ${filterDays} days)`,
    ];
    XLSX.utils.sheet_add_aoa(worksheet, [headers], { origin: "A1" });

    worksheet["!cols"] = [
      { wch: 5 },
      { wch: 20 },
      { wch: 12 },
      { wch: 12 },
      { wch: 25 },
      { wch: 20 },
      { wch: 50 },
      { wch: 12 },
      { wch: 30 },
    ];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Repositories");

    // Use classValue from first entry for filename
    const fileName = `${data[0]?.classValue || "GITHUB_Repos"}.xlsx`;
    XLSX.writeFile(workbook, fileName);
  };

  const clearAll = () => {
    setData([]);
    localStorage.removeItem("repos");
  };

  const displayData = filteredOnly
    ? data.filter((item) => {
        const avg = parseFloat(calculateAvg(item.commitDates, filterDays));
        return !isNaN(avgThreshold) && avg < avgThreshold;
      })
    : data;

  return (
    <div className="container py-5">
      <div className="card shadow-lg border-0 rounded-4 p-4">
        <h1 className="text-center text-primary fw-bold mb-4">
          GitHub Repo Commit Tracker
        </h1>

        {/* Inputs */}
        <div className="row g-3 mb-3">
          <div className="col-md-6">
            <textarea
              className="form-control"
              rows="5"
              placeholder="Enter Names (one per line)"
              value={names}
              onChange={(e) => setNames(e.target.value)}
            />
          </div>
          <div className="col-md-6">
            <textarea
              className="form-control"
              rows="5"
              placeholder="Enter Roll Numbers (one per line)"
              value={rollNumbers}
              onChange={(e) => setRollNumbers(e.target.value)}
            />
          </div>
        </div>

        <div className="mb-3">
          <input
            type="text"
            className="form-control"
            placeholder="Enter Class (same for all)"
            value={classValue}
            onChange={(e) => setClassValue(e.target.value)}
          />
        </div>

        <div className="mb-3">
          <textarea
            className="form-control"
            rows="5"
            placeholder="Enter GitHub Repo Links (one per line)"
            value={repoLinks}
            onChange={(e) => setRepoLinks(e.target.value)}
          />
        </div>

        {/* Controls */}
        <div className="row g-2 mb-3">
          <div className="col-md-4">
            <label className="form-label fw-bold">Filter Days:</label>
            <select
              className="form-select"
              value={filterDays}
              onChange={(e) => setFilterDays(Number(e.target.value))}
            >
              <option value={7}>7 Days</option>
              <option value={14}>14 Days</option>
              <option value={30}>30 Days</option>
            </select>
          </div>

          <div className="col-md-4">
            <label className="form-label fw-bold">
              Avg Commits {"<"} Threshold:
            </label>
            <input
              type="number"
              className="form-control"
              value={avgThreshold}
              onChange={(e) => setAvgThreshold(e.target.value)}
              placeholder="Enter threshold"
            />
          </div>

          <div className="col-md-4 d-flex align-items-end">
            <div className="form-check">
              <input
                type="checkbox"
                className="form-check-input"
                checked={filteredOnly}
                onChange={(e) => setFilteredOnly(e.target.checked)}
              />
              <label className="form-check-label">Show Below Threshold</label>
            </div>
          </div>
        </div>

        {/* Buttons */}
        <div className="d-flex gap-2 mb-3">
          <button
            onClick={fetchCommits}
            disabled={loading}
            className="btn btn-primary"
          >
            {loading ? "⏳ Fetching..." : "🔍 Fetch Commits"}
          </button>
          <button
            onClick={exportToExcel}
            disabled={data.length === 0}
            className="btn btn-success"
          >
            ⬇️ Export to Excel
          </button>
          <button
            onClick={clearAll}
            disabled={data.length === 0}
            className="btn btn-danger"
          >
            ❌ Clear All
          </button>
        </div>

        {globalError && <p className="text-danger">{globalError}</p>}

        {/* Output */}
        {displayData.length === 0 ? (
          <p className="text-muted text-center fst-italic">
            No repositories added yet.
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
                    <p className="mb-1">👤 Name: {item.name}</p>
                    <p className="mb-1">🆔 Roll No: {item.roll}</p>
                    <p className="mb-1">🏫 Class: {item.classValue}</p>
                    <p className="mb-1">👤 Owner: {item.username}</p>
                    <p className="mb-1">
                      🔗{" "}
                      <a href={item.repoLink} target="_blank" rel="noreferrer">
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
