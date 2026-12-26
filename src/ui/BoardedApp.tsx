import { ArrowLeft, ArrowRight, Plane } from 'lucide-react';
import { useCallback, useState, type ComponentType } from 'react';
import type {
  AirportDirectory,
  FlightHistoryService,
  InboxService,
  RendererInput,
  RenderService,
} from '../shared/contracts';
import { STEPS, Stepper, type StepId } from './components/Stepper';
import { ConnectStep } from './connect/ConnectStep';
import { CustomizeStep } from './customize/CustomizeStep';
import { useVideoSettings } from './customize/useVideoSettings';
import { ExportStep } from './export/ExportStep';
import { useExport } from './export/useExport';
import { ReviewStep } from './review/ReviewStep';
import { useLegEditor } from './review/useLegEditor';
import { useHistory } from './state/useHistory';
import { useInbox } from './state/useInbox';
import { createToastBus } from './toast/toast-bus';
import { ToastHost } from './toast/ToastHost';

export interface BoardedServices {
  inbox: InboxService;
  history: FlightHistoryService;
  render: RenderService;
}
export interface BoardedAppProps {
  services: BoardedServices;
  airports: AirportDirectory;
  PreviewComponent: ComponentType<{ input: RendererInput }>;
  /** Offer "Sign in with Google"; off unless the server has a Google client. */
  googleSignIn?: boolean;
  /** Stores the Google registration the owner enters in the app. */
  onGoogleSetup?: (clientId: string, clientSecret: string) => Promise<void>;
}

const HEADINGS: Record<StepId, string> = {
  connect: 'Find your flights',
  review: 'Check your travel history',
  customize: 'Shape your video',
  export: 'Take it with you',
};

export function BoardedApp(props: BoardedAppProps) {
  const { services, airports, PreviewComponent, googleSignIn = false, onGoogleSetup } = props;
  const [step, setStep] = useState<StepId>('connect');
  const [bus] = useState(createToastBus);
  const history = useHistory(services.history, bus);
  const { reload } = history;
  const onScanned = useCallback(() => reload(), [reload]);
  const inbox = useInbox(services.inbox, bus, onScanned);
  const editor = useLegEditor(history, airports);
  const settings = useVideoSettings(history.legs, history.trips, airports);
  const exporter = useExport(services.render, bus);

  const index = STEPS.findIndex((s) => s.id === step);
  const previous = STEPS[index - 1];
  const next = STEPS[index + 1];

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-line bg-paper/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-3 md:flex-row md:items-center md:gap-8">
          <h1 className="m-0 flex items-center gap-2 font-serif text-xl font-semibold tracking-[0.18em]">
            <Plane size={20} className="-rotate-12 text-accent" aria-hidden="true" />
            BOARDED
          </h1>
          <div className="flex-1">
            <Stepper current={step} onSelect={setStep} />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 pt-6 pb-28">
        <h2 className="m-0 mb-6 text-3xl font-medium tracking-tight sm:text-4xl">
          {HEADINGS[step]}
        </h2>
        {step === 'connect' && (
          <ConnectStep inbox={inbox} googleSignIn={googleSignIn} onGoogleSetup={onGoogleSetup} />
        )}
        {step === 'review' && <ReviewStep history={history} airports={airports} editor={editor} />}
        {step === 'customize' && (
          <CustomizeStep
            airports={airports}
            settings={settings}
            PreviewComponent={PreviewComponent}
          />
        )}
        {step === 'export' && (
          <ExportStep
            input={settings.input}
            exporter={exporter}
            PreviewComponent={PreviewComponent}
          />
        )}
        <div className="mt-6 flex justify-between gap-3">
          {previous ? (
            <button type="button" className="btn" onClick={() => setStep(previous.id)}>
              <ArrowLeft size={16} aria-hidden="true" /> Back to {previous.label}
            </button>
          ) : (
            <span />
          )}
          {next && (
            <button type="button" className="btn btn-primary" onClick={() => setStep(next.id)}>
              Continue to {next.label} <ArrowRight size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      </main>
      <ToastHost bus={bus} />
    </div>
  );
}
