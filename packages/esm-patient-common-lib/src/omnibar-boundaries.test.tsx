import React from 'react';
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type OmnibarContext,
  type OmnibarProviderProps,
  type OmnibarViewProps,
  withProviderBoundary,
  withViewBoundary,
} from './omnibar-contract';

// Behaviour of the copied boundaries, tested outside the folder so the copy itself stays verbatim.
const context: OmnibarContext = { scope: 'patient', patientUuid: 'p1', locale: 'en' };

// React's development build rethrows a render error inside an event listener before handing it to
// the boundary, and a browser reports that and carries on. vitest turns off happy-dom's capturing,
// which would let the throw escape, so this restores browser behaviour for the test.
const happyDomSettings = () =>
  (window as unknown as { happyDOM: { settings: { disableErrorCapturing: boolean } } }).happyDOM.settings;
const ignore = (event: ErrorEvent) => event.preventDefault();

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  happyDomSettings().disableErrorCapturing = false;
  window.addEventListener('error', ignore);
});

afterEach(() => {
  window.removeEventListener('error', ignore);
  happyDomSettings().disableErrorCapturing = true;
  vi.restoreAllMocks();
});

describe('withProviderBoundary', () => {
  const Provider: React.FC<OmnibarProviderProps> = ({ query, report }) => {
    if (query === 'boom') {
      throw new Error('quoting the record');
    }
    report({ query, status: 'ready', title: 'Patients', results: [] });
    return <p>provider for {query}</p>;
  };

  it('renders nothing when mounted without the host’s props', () => {
    const Bounded = withProviderBoundary(Provider);
    const { container } = render(<Bounded />);
    expect(container).toBeEmptyDOMElement();
  });

  it('reports a provider that throws as a failed group and names it in the console', () => {
    const report = vi.fn();
    const Bounded = withProviderBoundary(Provider, 'patients');
    render(<Bounded query="boom" context={context} report={report} />);

    expect(report).toHaveBeenCalledWith({ query: 'boom', status: 'error', title: 'Results' });
    expect(screen.queryByText(/quoting the record/)).not.toBeInTheDocument();
    expect(console.error).toHaveBeenCalledWith('Omnibar provider patients failed with Error');
  });

  it('keeps the title the provider last reported when it fails later', () => {
    const report = vi.fn();
    const Bounded = withProviderBoundary(Provider);
    const { rerender } = render(<Bounded query="jane" context={context} report={report} />);
    expect(report).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'ready', title: 'Patients' }));

    rerender(<Bounded query="boom" context={context} report={report} />);

    expect(report).toHaveBeenLastCalledWith({ query: 'boom', status: 'error', title: 'Patients' });
  });

  it('gives the provider another try when the query changes', () => {
    const report = vi.fn();
    const Bounded = withProviderBoundary(Provider);
    const { rerender } = render(<Bounded query="boom" context={context} report={report} />);
    expect(screen.queryByText(/provider for/)).not.toBeInTheDocument();

    rerender(<Bounded query="jane" context={context} report={report} />);

    expect(screen.getByText('provider for jane')).toBeInTheDocument();
    expect(report).toHaveBeenLastCalledWith(expect.objectContaining({ query: 'jane', status: 'ready' }));
  });
});

describe('withViewBoundary', () => {
  const View: React.FC<OmnibarViewProps> = ({ query }) => {
    if (query === 'boom') {
      throw new Error('quoting the record');
    }
    return <p>view for {query}</p>;
  };

  it('renders nothing when mounted without the host’s props', () => {
    const Bounded = withViewBoundary(View);
    const { container } = render(<Bounded />);
    expect(container).toBeEmptyDOMElement();
  });

  it('keeps a view that throws to its own section and reports the error', () => {
    const reportState = vi.fn();
    const Bounded = withViewBoundary(View, 'saved lists');
    render(<Bounded query="boom" context={context} contractVersion={1} reportState={reportState} />);

    expect(screen.getByText('This section couldn’t be shown.')).toBeInTheDocument();
    expect(screen.queryByText(/quoting the record/)).not.toBeInTheDocument();
    expect(reportState).toHaveBeenCalledWith('error');
    expect(console.error).toHaveBeenCalledWith('Omnibar view saved lists failed with Error');
  });

  it('shows the view again when the query changes', () => {
    const reportState = vi.fn();
    const Bounded = withViewBoundary(View);
    const { rerender } = render(
      <Bounded query="boom" context={context} contractVersion={1} reportState={reportState} />,
    );

    rerender(<Bounded query="hiv" context={context} contractVersion={1} reportState={reportState} />);

    expect(screen.getByText('view for hiv')).toBeInTheDocument();
    expect(screen.queryByText('This section couldn’t be shown.')).not.toBeInTheDocument();
  });
});
