import { Link } from "react-router-dom";
import { Icon } from "../components/Icon";
import { LiveScoreboard } from "../components/LiveScoreboard";

export function PublicLivePage() {
  return (
    <div className="public-page">
      <header className="public-header">
        <div className="public-brand">
          <img src="/brand/figsa-logo.jpg" alt="" />
          <div>
            <strong>FIGSA</strong>
            <span>Public live scores</span>
          </div>
        </div>
        <div className="field-row">
          <Link className="btn btn-secondary btn-small" to="/register">
            <Icon name="users" size={15} /> Register / check profile
          </Link>
          <Link className="btn btn-secondary btn-small" to="/">
            <Icon name="lock" size={15} /> Administrator sign in
          </Link>
        </div>
      </header>

      <main className="public-main">
        <div className="page-header">
          <div>
            <h1>Live scores</h1>
            <p>
              Fixtures, teams and scores published by FIGSA administrators. This board refreshes every
              15 seconds and shows no member or player information.
            </p>
          </div>
        </div>

        <LiveScoreboard publicBoard />

        <div className="notice-strip">
          <Icon name="info" size={17} />
          <span>
            Only events with publication switched on appear here. Results are provisional until
            confirmed by the tournament office and may be corrected after review.
          </span>
        </div>
      </main>

      <footer className="public-footer">
        <span>Federation of Indigenous Games South Africa</span>
        <span className="muted">Demo branding and scores must be verified before public use.</span>
      </footer>
    </div>
  );
}
