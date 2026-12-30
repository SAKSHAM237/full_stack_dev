import React from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';

const SPEEDS = [1, 60, 600, 3600];
const MAX_OFFSET_HOURS = 48;

export default function TimeScrubber({
  simDate,
  offsetMs,
  isPlaying,
  speedMultiplier,
  onOffsetChange,
  onTogglePlay,
  onCycleSpeed,
  onResetNow,
}) {
  const offsetHours = offsetMs / (60 * 60 * 1000);
  const formattedOffset =
    Math.abs(offsetMs) < 1500
      ? 'LIVE'
      : `${offsetHours >= 0 ? '+' : ''}${offsetHours.toFixed(1)}h`;

  const dateText = simDate.toLocaleString([], {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  return (
    <div className="time-scrubber glass-panel hud-interactive" aria-label="Time Scrubber">
      <div className="time-scrubber-top">
        <span className="time-readout">{dateText}</span>
        <span className="time-offset-badge">{formattedOffset}</span>
      </div>

      <div className="time-controls-row">
        <button
          type="button"
          className="time-mini-btn"
          title={isPlaying ? 'Pause simulation' : 'Play simulation'}
          aria-label={isPlaying ? 'Pause time' : 'Play time'}
          onClick={onTogglePlay}
        >
          {isPlaying ? <Pause size={12} /> : <Play size={12} />}
        </button>

        <button
          type="button"
          className={`time-mini-btn${speedMultiplier > 1 ? ' active' : ''}`}
          title="Cycle simulation speed"
          onClick={() => {
            const idx = SPEEDS.indexOf(speedMultiplier);
            onCycleSpeed(SPEEDS[(idx + 1) % SPEEDS.length]);
          }}
        >
          {speedMultiplier}x
        </button>

        <input
          className="time-range-input"
          type="range"
          min={-MAX_OFFSET_HOURS * 60}
          max={MAX_OFFSET_HOURS * 60}
          step={5}
          value={Math.round(offsetMs / 60000)}
          aria-label="Time offset from -48 hours to +48 hours"
          onChange={(e) => onOffsetChange(Number(e.target.value) * 60000)}
        />

        <button
          type="button"
          className="time-mini-btn"
          title="Reset to current live time"
          onClick={onResetNow}
        >
          <RotateCcw size={11} style={{ marginRight: 4 }} />
          Now
        </button>
      </div>
    </div>
  );
}
