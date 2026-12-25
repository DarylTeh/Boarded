import { Palette } from 'lucide-react';
import { THEME_PRESETS, themeGroups } from '../../shared/constants/video-theme';
import { themeColor } from '../../shared/utils/video-theme';
import type { VideoSettings } from './useVideoSettings';

/**
 * Colour pickers for the video. The list comes from themeGroups, so a colour added to the theme
 * shows up here without touching this file.
 */
export function ThemePanel({ settings }: { settings: VideoSettings }) {
  const { theme } = settings;
  const active = THEME_PRESETS.find((p) => JSON.stringify(p.theme) === JSON.stringify(theme));
  return (
    <details className="card p-0" open>
      <summary className="flex cursor-pointer items-center gap-2 p-5 font-medium">
        <Palette size={18} className="text-accent" aria-hidden="true" /> Video colours
      </summary>
      <div className="flex flex-col gap-5 border-t border-line p-5">
        <div role="radiogroup" aria-label="Colour preset" className="flex flex-wrap gap-2">
          {THEME_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              role="radio"
              aria-checked={preset === active}
              className={`btn ${preset === active ? 'border-accent text-accent' : ''}`}
              onClick={() => settings.setTheme(preset.theme)}
            >
              <span
                aria-hidden="true"
                className="h-4 w-4 rounded-full border border-line"
                style={{ background: preset.theme.background }}
              />
              {preset.label}
            </button>
          ))}
          {!active && <span className="self-center text-xs text-muted">Custom colours</span>}
        </div>
        {themeGroups(theme).map((group) => (
          <fieldset key={group.title} className="m-0 border-0 p-0">
            <legend className="mb-2 p-0 text-xs text-muted">{group.title}</legend>
            <div className="flex flex-wrap gap-x-5 gap-y-3">
              {group.fields.map((field) => (
                <label key={field.path} className="flex items-center gap-2 text-sm">
                  <input
                    type="color"
                    className="h-8 w-10 cursor-pointer rounded border border-line bg-transparent p-0.5"
                    value={themeColor(theme, field.path).toLowerCase()}
                    onChange={(e) => settings.setThemeColor(field.path, e.target.value)}
                  />
                  {field.label}
                </label>
              ))}
            </div>
            {group.title === 'Icons' && (
              <p className="m-0 mt-2 text-xs text-muted">
                Only flights are imported today, so the video shows the plane. The other icons are
                ready for car, train and bus trips.
              </p>
            )}
          </fieldset>
        ))}
      </div>
    </details>
  );
}
