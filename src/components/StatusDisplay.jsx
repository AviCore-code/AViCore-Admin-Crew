import { classify, decimalToHHMM, formatDateTime, STATUS_LABEL } from "../utils/statusCompute.js";
import { useStatusDisplayStyle, gaugeArcPath, gaugeTick } from "../utils/statusDisplayStyle.js";

// Round dial for one figure - the "gauge" display style (see
// statusDisplayStyle.js). `frac` is how full the arc is (0..1); `tick` marks
// a threshold on the dial (warning level for a limit, the minimum for a
// currency). Same card, label and badge as the bar, so the grids line up.
export function Gauge({ label, short, group, s, frac, tick, main, sub }) {
  const path = gaugeArcPath();
  const t = tick != null ? gaugeTick(tick) : null;
  const pct = Math.max(0, Math.min(100, frac * 100));
  return (
    <div className={`mystatus-bar mystatus-gauge${group ? " g-" + group : ""}`} role="img" aria-label={`${label}: ${main}${sub ? " " + sub : ""} — ${STATUS_LABEL[s]}`}>
      <div className="mystatus-bar-head">
        {/* short name: used where the dials are small (phone, gauge mode) */}
        <span>{short && <span className="mystatus-lbl-short">{short}</span>}<span className="mystatus-lbl-full">{label}</span></span>
        <span className={`mystatus-badge ${s}`}>{STATUS_LABEL[s]}</span>
      </div>
      <svg className="mystatus-gauge-svg" viewBox="0 8 120 82" aria-hidden="true">
        <path d={path} pathLength="100" className="mystatus-gauge-track" />
        {pct > 0 && <path d={path} pathLength="100" className={`mystatus-gauge-fill ${s}`} strokeDasharray={`${pct} 100`} />}
        {t && <line x1={t.inner[0]} y1={t.inner[1]} x2={t.outer[0]} y2={t.outer[1]} className="mystatus-gauge-tick" />}
        <text x="60" y="62" className="mystatus-gauge-main">{main}</text>
        {sub && <text x="60" y="78" className="mystatus-gauge-sub">{sub}</text>}
      </svg>
    </div>
  );
}

// Gauge style: every limit and currency figure as one row of dials, in the
// same order as the All Status table columns (Capt. Weera, 23 Dec 2026).
// Each group has its own light card tint - 168 h cycle, DT, FT, currency -
// so the row reads in blocks without section headings. Wraps to 6 / 4 per
// row on tablets and phones (MyStatus.css .mystatus-strip).
export function GaugeOverview({ stats, limits, recoveryRest }) {
  const rr = recoveryRest;
  const lim = (group, short, value, limit, sOverride) => {
    const s = sOverride || classify(value, limit);
    return (
      <Gauge key={short} group={group} label={short} s={s}
        frac={Math.min(1, value / limit.max)}
        tick={limit.warn != null && limit.max ? limit.warn / limit.max : null}
        main={decimalToHHMM(value)} sub={`/ ${decimalToHHMM(limit.max)}`} />
    );
  };
  const min = (short, value, minimum, hhmm) => (
    <MinGauge key={short} group="cur" label={short} value={value} min={minimum}
      s={value >= minimum ? "ok" : "warn"}
      main={hhmm ? decimalToHHMM(value) : String(value)}
      unit={`/ ≥${hhmm ? decimalToHHMM(minimum) : minimum}`} />
  );
  const toCount = stats.toDay90 + stats.toNight90;
  const landCount = stats.landDay90 + stats.landNight90;
  return (
    <div className="mystatus-strip">
      {lim("cyc", "168H CYCLE", rr.ongoing ? 0 : (rr.hoursSinceLastRest ?? 0),
        { warn: limits.recoveryRestCycleWarnHours ?? 132, max: limits.recoveryRestCycleMaxHours }, rr.status)}
      {lim("dt", "DT 7D", stats.dt7d, limits.dt7d)}
      {lim("dt", "DT 14D", stats.dt14d, limits.dt14d)}
      {lim("dt", "DT 28D", stats.dt28d, limits.dt28d)}
      {lim("ft", "FT 7D", stats.ft7d, limits.ft7d)}
      {lim("ft", "FT 28D", stats.ft28d, limits.ft28d)}
      {lim("ft", "FT 365D", stats.ft365d, limits.ft365d)}
      {min("FT 90D", stats.ft90d, limits.ft90dMin, true)}
      {min("T/O 90D", toCount, limits.takeoffLandingMin90d)}
      {min("L/D 90D", landCount, limits.takeoffLandingMin90d)}
      {min("I.APP 180D", stats.iApp180, limits.iappMin180d)}
      {min("IFR 180D", stats.ifr180, limits.ifrMin180d, true)}
    </div>
  );
}

// DT and FT rolling groups. One wrapper so the gauge layout can put the
// two groups side by side on PC / iPad / tablet (one screen, no scrolling -
// Capt. Weera, 23 Dec 2026); with bars it is a plain block, same as before.
export function DutyFlightSection({ stats, limits }) {
  return (
    <div className="mystatus-dtft">
      <div>
        <h3 className="mystatus-section">Duty Time (Rolling)</h3>
        <div className="mystatus-grid">
          <Bar label="DT 7D" value={stats.dt7d} limit={limits.dt7d} />
          <Bar label="DT 14D" value={stats.dt14d} limit={limits.dt14d} />
          <Bar label="DT 28D" value={stats.dt28d} limit={limits.dt28d} />
        </div>
      </div>
      <div>
        <h3 className="mystatus-section">Flight Time (Rolling)</h3>
        <div className="mystatus-grid">
          <Bar label="FT 7D" value={stats.ft7d} limit={limits.ft7d} />
          <Bar label="FT 28D" value={stats.ft28d} limit={limits.ft28d} />
          <Bar label="FT 365D" value={stats.ft365d} limit={limits.ft365d} />
        </div>
      </div>
    </div>
  );
}

// "Must reach at least" figures (T/O, L/D, I.APP, IFR, FT 90D) as a gauge:
// the dial fills up to the minimum, full once it is met.
function MinGauge({ label, short, group, value, min, s, main, unit }) {
  const frac = min > 0 ? Math.min(1, (Number(value) || 0) / min) : 1;
  return <Gauge label={label} short={short} group={group} s={s} frac={frac} main={main} sub={unit} />;
}

// Wraps in mystatus-note styling, red for a hard violation, amber otherwise.
function Note({ exc, children }) {
  return <div className={`mystatus-note${exc ? " exc" : ""}`}>{children}</div>;
}

export function Bar({ label, short, value, limit, s: sOverride }) {
  const style = useStatusDisplayStyle();
  const s = sOverride || classify(value, limit);
  const pct = Math.min(100, (value / limit.max) * 100);
  if (style === "gauge") {
    return (
      <Gauge
        label={label} short={short} s={s} frac={pct / 100}
        tick={limit.warn != null && limit.max ? limit.warn / limit.max : null}
        main={decimalToHHMM(value)} sub={`/ ${decimalToHHMM(limit.max)}`}
      />
    );
  }
  return (
    <div className="mystatus-bar">
      <div className="mystatus-bar-head">
        <span>{label}</span>
        <span className={`mystatus-badge ${s}`}>{STATUS_LABEL[s]}</span>
      </div>
      <div className="mystatus-bar-track"><div className={`mystatus-bar-fill ${s}`} style={{ width: `${pct}%` }} /></div>
      <div className="mystatus-bar-value">{decimalToHHMM(value)} / {decimalToHHMM(limit.max)}</div>
    </div>
  );
}

export function Metric({ label, value, unit, s }) {
  return (
    <div className="mystatus-metric">
      <div className="mystatus-metric-label">{label}</div>
      <div className="mystatus-metric-row">
        <span>{value}{unit && <small>{unit}</small>}</span>
        {s && <span className={`mystatus-badge ${s}`}>{STATUS_LABEL[s]}</span>}
      </div>
    </div>
  );
}

// Shared between My Status and All Status so the two never drift.
export function CurrencySection({ stats, limits }) {
  const style = useStatusDisplayStyle();
  const toCount = stats.toDay90 + stats.toNight90;
  const landCount = stats.landDay90 + stats.landNight90;
  if (style === "gauge") {
    const st = (v, m) => (v >= m ? "ok" : "warn");
    return (
      <div className="mystatus-grid mystatus-gauge-grid">
        <MinGauge label="T/O (90D)" short="T/O 90D" value={toCount} min={limits.takeoffLandingMin90d} s={st(toCount, limits.takeoffLandingMin90d)} main={String(toCount)} unit={`/ ≥${limits.takeoffLandingMin90d}`} />
        <MinGauge label="LANDING (90D)" short="L/D 90D" value={landCount} min={limits.takeoffLandingMin90d} s={st(landCount, limits.takeoffLandingMin90d)} main={String(landCount)} unit={`/ ≥${limits.takeoffLandingMin90d}`} />
        <MinGauge label="I.APP (180D)" short="I.APP" value={stats.iApp180} min={limits.iappMin180d} s={st(stats.iApp180, limits.iappMin180d)} main={String(stats.iApp180)} unit={`/ ≥${limits.iappMin180d}`} />
        <MinGauge label="IFR HOURS (180D)" short="IFR 180D" value={stats.ifr180} min={limits.ifrMin180d} s={st(stats.ifr180, limits.ifrMin180d)} main={decimalToHHMM(stats.ifr180)} unit={`/ ≥${decimalToHHMM(limits.ifrMin180d)}`} />
        <MinGauge label="FLIGHT TIME (90D)" short="FT 90D" value={stats.ft90d} min={limits.ft90dMin} s={st(stats.ft90d, limits.ft90dMin)} main={decimalToHHMM(stats.ft90d)} unit={`/ ≥${decimalToHHMM(limits.ft90dMin)}`} />
      </div>
    );
  }
  return (
    <div className="mystatus-metric-grid">
      <Metric label="T/O (90D)" value={toCount} s={toCount >= limits.takeoffLandingMin90d ? "ok" : "warn"} unit={`/ ≥${limits.takeoffLandingMin90d}`} />
      <Metric label="LANDING (90D)" value={landCount} s={landCount >= limits.takeoffLandingMin90d ? "ok" : "warn"} unit={`/ ≥${limits.takeoffLandingMin90d}`} />
      <Metric label="I.APP (180D)" value={stats.iApp180} s={stats.iApp180 >= limits.iappMin180d ? "ok" : "warn"} unit={`/ ≥${limits.iappMin180d}`} />
      <Metric label="IFR HOURS (180D)" value={decimalToHHMM(stats.ifr180)} s={stats.ifr180 >= limits.ifrMin180d ? "ok" : "warn"} unit={`[h]:mm / ≥${decimalToHHMM(limits.ifrMin180d)}`} />
      <Metric label="FLIGHT TIME (90D)" value={decimalToHHMM(stats.ft90d)} s={stats.ft90d >= limits.ft90dMin ? "ok" : "warn"} unit={`[h]:mm / ≥${decimalToHHMM(limits.ft90dMin)}`} />
    </div>
  );
}

// End of the last COMPLETED qualifying rest = report time of the first
// duty after it = the start of the current 168h Duty Cycle. The hours
// shown keep counting even while the pilot is currently resting - the
// cycle only resets when that rest is closed by the next duty. The next
// Recovery Rest must START within cycleMaxHours of the cycle start
// (OPS-CM-01 7.12.4).
export function RecoveryRestCard({ result, limits, hideBar = false }) {
  const { lastQualifyingRestStart, lastQualifyingRestEnd, hoursSinceLastRest, ongoing, ongoingRestStart, restInProgress, restInProgressStart, status } = result;
  const deadline = lastQualifyingRestEnd
    ? new Date(lastQualifyingRestEnd.getTime() + limits.recoveryRestCycleMaxHours * 3600000)
    : null;

  // The most recent rest to display: one already qualifying right now
  // ("Resting") takes priority, then one that's started but hasn't reached
  // 36h/2 local nights yet ("On Process"), otherwise the last completed one.
  const now = new Date();
  const restStart = ongoing ? ongoingRestStart : restInProgress ? restInProgressStart : lastQualifyingRestStart;
  const restEnd = (ongoing || restInProgress) ? null : lastQualifyingRestEnd;
  const restHours = restStart ? ((restEnd || now) - restStart) / 3600000 : null;

  return (
    <div className="mystatus-metric-grid">
      <div className="mystatus-metric">
        <div className="mystatus-metric-label">Current 168 hr Duty Cycle</div>
        <div className="mystatus-metric-row">
          <span>
            {lastQualifyingRestEnd
              ? `Started ${formatDateTime(lastQualifyingRestEnd)} (first duty after Recovery Rest)`
              : ongoing ? "Not started yet (currently resting)" : "No Recovery Rest found in Daily Duty"}
          </span>
          <span className={`mystatus-badge ${status}`}>{STATUS_LABEL[status]}</span>
        </div>
        {lastQualifyingRestEnd && ongoing && (
          <div className="mystatus-note">Currently resting — already counts as the next Recovery Rest (started on time)</div>
        )}
        {lastQualifyingRestEnd && !ongoing && deadline && (
          <div className="mystatus-note">Next Recovery Rest must start before {formatDateTime(deadline)}</div>
        )}
        {!lastQualifyingRestEnd && ongoing && (
          <div className="mystatus-note">The 168 hr cycle will start counting at the next return to duty.</div>
        )}
      </div>
      {!hideBar && <Bar
        label="168 hrs. Duty Cycle"
        short="168 HR"
        // Once the ongoing rest already qualifies (36h+/2 nights, checked
        // within dutyPeriods.js), the next 168h requirement is already
        // secured even though the cycle isn't formally closed until a new
        // duty starts - showing 0 here communicates "covered" instead of
        // the old cycle's climbing hours, which would otherwise look
        // alarming right when there's nothing left to worry about. This is
        // distinct from an ongoing rest that HASN'T qualified yet, where
        // hoursSinceLastRest is still shown (handled by dutyPeriods.js
        // never setting ongoing=true until qualification is reached; note
        // that figure is capped at the last logged duty's Stop time, not
        // live wall-clock - see cappedAsOfDate in checkRecoveryRest168).
        value={ongoing ? 0 : (hoursSinceLastRest ?? 0)}
        limit={{ warn: limits.recoveryRestCycleWarnHours ?? 132, max: limits.recoveryRestCycleMaxHours }}
        s={status}
      />}
      <div className="mystatus-metric">
        <div className="mystatus-metric-label">Latest Recovery Rest</div>
        <div className="mystatus-metric-row">
          <span>
            {restStart
              ? `${formatDateTime(restStart)} – ${restEnd ? formatDateTime(restEnd) : "now"} (${decimalToHHMM(restHours)} hrs)`
              : "Not found in Daily Duty"}
          </span>
          {restStart && ongoing && <span className="mystatus-badge ok">Resting</span>}
          {restStart && !ongoing && restInProgress && <span className="mystatus-badge info">On Process</span>}
        </div>
        {restStart && !ongoing && restInProgress && (
          <div className="mystatus-note">On Process — needs 36 hrs including 2 local nights off duty to qualify as a Recovery Rest.</div>
        )}
      </div>
    </div>
  );
}

// OPS-CM-01 7.9.2 - Standby Other Than Base Airport. Shows every Duty
// Period that was led by a Standby run escalating into an actual duty
// report (buildDutyPeriods's `standby` field), plus any standby period on
// its own that broke the standbyMaxHours cap even without ever escalating into duty
// (checkStandbyDurationViolations - buildDutyPeriods only evaluates
// standby duration in the context of an escalation, so a standby that was
// simply released without being called out still needs this separate,
// unconditional check).
export function StandbyFdpSection({ periods, standbyViolations, limits }) {
  const escalated = periods.filter((p) => p.standby);
  // Standalone violations already covered by an escalated period above
  // (same standby start) are skipped here to avoid listing the same
  // standby twice.
  const escalatedStarts = new Set(escalated.map((p) => p.standby.start.getTime()));
  const standaloneExceeded = (standbyViolations || [])
    .filter((v) => v.status === "exc" && !escalatedStarts.has(v.start.getTime()));

  if (!escalated.length && !standaloneExceeded.length) {
    return <div className="mystatus-note">No Standby found in Daily Duty that needs an FDP adjustment.</div>;
  }

  return (
    <div className="mystatus-standby-list">
      {escalated.map((p, i) => (
        <div key={`e${i}`} className="mystatus-standby-row">
          <div className="mystatus-metric-row">
            <span>{formatDateTime(p.standby.start)} – {formatDateTime(p.standby.end)} Standby ({decimalToHHMM(p.standby.hours)} hrs) → report {formatDateTime(p.start)}</span>
            <span className={`mystatus-badge ${p.status}`}>{STATUS_LABEL[p.status]}</span>
          </div>
          <Note>
            Max FDP {decimalToHHMM(p.maxFdp)} hrs
            {p.standby.reductionHours > 0
              ? ` (reduced by ${decimalToHHMM(p.standby.reductionHours)} hrs — standby ran over the ${limits.standbyFdpReductionFreeHours}h free window)`
              : " (no reduction — standby stayed within the free window, or most of it fell overnight)"}
          </Note>
          {p.standby.exceedsMaxStandby && (
            <Note exc>Standby itself ran {decimalToHHMM(p.standby.hours)} hrs, over the {limits.standbyMaxHours}h max (7.9.2(a) / 7.17.3.4)</Note>
          )}
          {p.standby.exceedsCombinedAwake && (
            <Note exc>Standby + FDP combined = {decimalToHHMM(p.standby.combinedAwakeHours)} hrs, over the {limits.standbyPlusFdpMaxAwakeHours}h max (7.9.2(b))</Note>
          )}
        </div>
      ))}
      {standaloneExceeded.map((v, i) => (
        <div key={`s${i}`} className="mystatus-standby-row">
          <div className="mystatus-metric-row">
            <span>{formatDateTime(v.start)} – {formatDateTime(v.end)} Standby ({decimalToHHMM(v.hours)} hrs), not called out</span>
            <span className="mystatus-badge exc">{STATUS_LABEL.exc}</span>
          </div>
          <Note exc>Standby duration exceeds the {limits.standbyMaxHours}h max (7.9.2(a) / 7.17.3.4)</Note>
        </div>
      ))}
    </div>
  );
}
