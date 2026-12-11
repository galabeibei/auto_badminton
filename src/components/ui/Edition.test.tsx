import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BetaBadge, EditionLink } from './Edition';

describe('edition switching', () => {
  it('links from the main edition to the one on trial', () => {
    render(<EditionLink url="./beta/" label="試用新版" />);
    expect(screen.getByRole('link', { name: '試用新版' })).toHaveAttribute('href', './beta/');
  });

  it('links from the trial back to the main edition', () => {
    render(<EditionLink url="../" label="回到正式版" />);
    expect(screen.getByRole('link', { name: '回到正式版' })).toHaveAttribute('href', '../');
  });

  it('hides the link when the build has no other edition to point at', () => {
    const { container } = render(<EditionLink url="" label="試用新版" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the Beta badge only on the edition on trial', () => {
    const { rerender } = render(<BetaBadge show />);
    expect(screen.getByText('Beta')).toBeInTheDocument();
    rerender(<BetaBadge show={false} />);
    expect(screen.queryByText('Beta')).not.toBeInTheDocument();
  });
});
