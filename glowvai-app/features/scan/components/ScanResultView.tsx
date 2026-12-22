import React, { useState } from 'react';
import { AlertTriangle, Smartphone, Trash2 } from 'lucide-react';
import type { SkinAnalysisResult } from '../../../core/services/skinModelService';
import { metricFillPercent, metricLevel, metricScoreText } from '../services/scanDisplay';
import { RoutineSection } from '../recommendations/RoutineSection';

const SKIN_TYPE_LABEL: Record<SkinAnalysisResult['skinProfile']['skinType'], string> = {
  oily: 'Oily',
  dry: 'Dry',
  combination: 'Combination',
  normal: 'Normal',
  uncertain: 'Not sure',
};

// Where a stored report was worked out. The website takes no photos now: these come from earlier web scans only.
const SOURCE_NOTE: Record<SkinAnalysisResult['inferenceMethod'], string> = {
  backend_cnn: 'Saved in this browser from an earlier web scan. That photo was analysed on the scan server.',
  onnx_on_device: 'Saved in this browser from an earlier web scan. That photo was analysed in this browser.',
};

const SEVERITY_LABEL: Record<SkinAnalysisResult['concerns'][number]['severity'], string> = {
  mild: 'Mild',
  moderate: 'Moderate',
  pronounced: 'Pronounced',
};

interface ScanResultViewProps {
  result: SkinAnalysisResult;
  onRetake: () => void;
  onDelete: () => void;
}

/** A saved result: skin type, the visible concerns and a catalogue routine. */
export const ScanResultView: React.FC<ScanResultViewProps> = ({ result, onRetake, onDelete }) => {
  const [confirming, setConfirming] = useState(false);
  const concerns = result.concerns.filter((c) => !(result.hiddenConcerns ?? []).includes(c.key));
  const presentConcerns = concerns.filter((c) => c.present);
  const lowConfidence = result.status === 'low_confidence';

  return (
    <>
      <div className="gva-split">
        <div className="gva-split-main">
          {lowConfidence && (
            <div className="gva-notice is-warn" role="status">
              <AlertTriangle size={18} />
              <span>Low confidence result. Lighting or angle may have affected it, so treat it as a rough guide.</span>
            </div>
          )}

          {result.skinScore && (
            <div className="gva-score">
              <span className="gva-ring gva-ring-xl gva-score-ring">
                <svg viewBox="0 0 120 120" aria-hidden="true" focusable="false">
                  <circle className="gva-arc-track" cx="60" cy="60" r="52" />
                  <circle className="gva-arc-fill" cx="60" cy="60" r="52" pathLength={100} strokeDasharray={`${Math.max(0, Math.min(100, result.skinScore.score))} 100`} />
                </svg>
                <span className="gva-score-num" aria-label={`Skin score ${result.skinScore.score} out of 100`}>{result.skinScore.score}</span>
              </span>
              <div>
                <span className="gva-stat-value">Skin score{result.skinScore.label ? `: ${result.skinScore.label}` : ''}</span>
                <span className="gva-stat-label">{result.skinScore.caption}</span>
              </div>
            </div>
          )}

          <div className="gva-stats">
            <div className="gva-stat">
              <span className="gva-stat-label">Skin type</span>
              <span className="gva-stat-value">{SKIN_TYPE_LABEL[result.skinProfile.skinType]}</span>
            </div>
            <div className="gva-stat">
              <span className="gva-stat-label">Concerns seen</span>
              <span className="gva-stat-value">
                {presentConcerns.length} of {concerns.length}
              </span>
            </div>
            <div className="gva-stat">
              <span className="gva-stat-label">Model confidence</span>
              <span className="gva-stat-value">{Math.round(result.confidence * 100)}%</span>
            </div>
          </div>

          {result.metrics ? (
            result.metrics.length > 0 && (
              <section className="gva-section">
                <h2 className="gva-section-title">What we measured</h2>
                <ul className="gva-measures">
                  {result.metrics.map((m) => {
                    const fill = metricFillPercent(m.score);
                    const text = metricScoreText(m.score);
                    return (
                      <li key={m.key} className={`gva-measure${m.score >= 0.5 ? ' is-present' : ''}`}>
                        <div className="gva-measure-head">
                          <span className="gva-measure-name">{m.label}</span>
                          {m.estimate && <span className="gva-tag is-quiet">Estimate</span>}
                          <span className="gva-tag">{metricLevel(m.score)}{text ? `, ${text}` : ''}</span>
                        </div>
                        {fill && (
                          <div className="gva-meter" aria-hidden="true">
                            <span className="gva-meter-fill" style={{ width: `${fill}%` }} />
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            )
          ) : concerns.length > 0 && (
          <section className="gva-section">
            <h2 className="gva-section-title">Visible skin concerns</h2>
            <ul className="gva-measures">
              {concerns.map((concern) => (
                <li key={concern.key} className={`gva-measure${concern.present ? ' is-present' : ''}`}>
                  <div className="gva-measure-head">
                    <span className="gva-measure-name">{concern.label}</span>
                    <span className={`gva-tag${concern.present ? '' : ' is-quiet'}`}>
                      {concern.present ? SEVERITY_LABEL[concern.severity] : 'Not detected'}
                    </span>
                  </div>
                  <div className="gva-meter" aria-hidden="true">
                    <span className="gva-meter-fill" style={{ width: `${Math.round(concern.score * 100)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </section>
          )}

          <p className="gva-disclaimer">{result.disclaimer}</p>
        </div>

        <div className="gva-split-side">
          <RoutineSection result={result} />
          <button type="button" className="gva-btn gva-btn-secondary" onClick={onRetake}>
            <Smartphone size={18} />
            About the app skin scan
          </button>
          <p className="gva-hint">{SOURCE_NOTE[result.inferenceMethod] ?? 'Saved in this browser from an earlier web scan.'}</p>
          {confirming ? (
            <div className="gva-delete" role="group" aria-label="Delete this report">
              <p className="gva-hint">Delete this report from this browser? This cannot be undone.</p>
              <button type="button" className="gva-btn gva-btn-danger" onClick={onDelete}>
                <Trash2 size={18} />
                Yes, delete it
              </button>
              <button type="button" className="gva-textbtn" onClick={() => setConfirming(false)}>
                Keep it
              </button>
            </div>
          ) : (
            <button type="button" className="gva-textbtn" onClick={() => setConfirming(true)}>
              Delete this report
            </button>
          )}
        </div>
      </div>
    </>
  );
};
