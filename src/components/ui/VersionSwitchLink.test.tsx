import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { VersionSwitchLink } from './VersionSwitchLink';

describe('VersionSwitchLink', () => {
  it('links to the new edition when the build says where it is', () => {
    render(<VersionSwitchLink url="./beta/" />);
    expect(screen.getByRole('link', { name: '試用新版' })).toHaveAttribute('href', './beta/');
  });

  it('renders nothing when no other edition is published', () => {
    const { container } = render(<VersionSwitchLink url="" />);
    expect(container).toBeEmptyDOMElement();
  });
});
