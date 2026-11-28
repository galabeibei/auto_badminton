import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BetaBadge, ClassicLink } from './Edition';

describe('edition switching', () => {
  it('links back to the classic edition when the build says where it is', () => {
    render(<ClassicLink url="../" />);
    expect(screen.getByRole('link', { name: '回到舊版' })).toHaveAttribute('href', '../');
  });

  it('hides the link when there is no classic edition to go back to', () => {
    const { container } = render(<ClassicLink url="" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the Beta badge only while on trial', () => {
    const { rerender } = render(<BetaBadge show />);
    expect(screen.getByText('Beta')).toBeInTheDocument();
    rerender(<BetaBadge show={false} />);
    expect(screen.queryByText('Beta')).not.toBeInTheDocument();
  });
});
