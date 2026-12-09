import { Icon } from "./Icon";

const levels = ["National", "Provincial", "Districts", "Municipality", "Cluster", "Local", "Village", "Admin Level"];

const games = [
  "Moruba",
  "Ludo",
  "FIFA 21",
  "Diketo",
  "Mr/Miss Traditional",
  "Catsin",
  "Wool",
  "Pool",
  "Bicycle",
  "Net Ball",
  "Gove-la",
  "Khokho",
  "Kgati",
  "Dibeke",
  "Draft Chess",
  "Morabaraba",
  "Sack Jump",
  "Volley Ball",
  "FIFA",
  "Ally",
];

export function CompetitionReference() {
  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2>Competition settings and ratings — reference only</h2>
          <p>Structure transcribed from the supplied reference sheet. No official amounts have been configured.</p>
        </div>
        <span className="pill pill-amber">Provisional</span>
      </div>
      <div className="card-body">
        <div className="alert alert-warning mb-16">
          <Icon name="alert" size={18} />
          <span>
            The scanned settings sheet is not clear enough to enter budget, points or prize amounts safely. The
            structure below is recorded for review only. Confirm the source document with FIGSA before capturing any
            amounts or applying ratings to competitions.
          </span>
        </div>

        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Level</th>
                <th>Budget</th>
                <th>Points</th>
                <th>1st prize</th>
                <th>2nd prize</th>
                <th>3rd prize</th>
                <th>4th–12th prize</th>
              </tr>
            </thead>
            <tbody>
              {levels.map((level) => (
                <tr key={level}>
                  <td className="cell-title">{level}</td>
                  <td className="muted">Not configured</td>
                  <td className="muted">Not configured</td>
                  <td className="muted">Not configured</td>
                  <td className="muted">Not configured</td>
                  <td className="muted">Not configured</td>
                  <td className="muted">Not configured</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <hr className="divider" />
        <h3 style={{ fontSize: "0.98rem", marginBottom: 6 }}>Games and activities — provisional names</h3>
        <p className="small muted" style={{ marginBottom: 12 }}>
          Names read from the supplied list. Spelling and whether each item is an official FIGSA code must be
          confirmed. Provisional code records were added to the Sporting codes section without fees so they can be
          renamed, edited or deactivated.
        </p>
        <div className="flex wrap gap-8">
          {games.map((game) => (
            <span className="pill pill-grey" key={game}>
              {game}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
