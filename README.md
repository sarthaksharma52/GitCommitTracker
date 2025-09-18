# Git Commit Tracker

A React & Vite application that allows you to track GitHub repository commits and calculate average commits over a customizable period.

## Features

- Paste multiple GitHub repository links to fetch commit data.
- Displays total commits and average commits over the last 7, 14, or 30 days.
- Dynamic filtering by number of days.
- Filter repositories by average commits below a given threshold.
- Store and manage repository data locally with options to delete or clear all.
- Global average commits calculation across all tracked repositories.

## Tech Stack

- **Frontend:** React.js, Vite, Bootstrap
- **API:** GitHub REST API
- **Storage:** Local Storage

## Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/sarthaksharma52/GitCommitTracker.git
   cd GitCommitTracker
Install dependencies:

bash
Copy code
npm install
Create a .env file in the root and add your GitHub token (optional but recommended to avoid rate limits):

env
Copy code
VITE_GH_TOKEN=your_github_token_here
Run the app:

bash
Copy code
npm run dev
Open http://localhost:5173 in your browser.

Usage
Paste GitHub repository links (one per line) in the textarea.

Click Fetch Commits to retrieve data.

Use Filter Days to adjust the commit calculation period.

Set a threshold and click Filter by Avg Commits to see repositories with low activity.

Delete or clear repositories as needed.

License
This project is licensed under the MIT License.
