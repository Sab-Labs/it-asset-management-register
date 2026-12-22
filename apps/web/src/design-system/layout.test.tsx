import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  Card,
  CenteredPanel,
  Columns,
  DetailList,
  Heading,
  Inline,
  PageHeader,
  Stack,
  Text,
} from './layout';

afterEach(() => {
  cleanup();
});

describe('layout containers', () => {
  it('render their children at every gap', () => {
    render(
      <Stack gap="sm">
        <Inline gap="lg">
          <span>Inline child</span>
        </Inline>
        <Columns gap="md">
          <span>Column child</span>
        </Columns>
        <Stack>
          <Inline>
            <Columns>
              <span>Default gaps</span>
            </Columns>
          </Inline>
        </Stack>
      </Stack>,
    );

    for (const text of ['Inline child', 'Column child', 'Default gaps']) {
      expect(screen.getByText(text)).toBeTruthy();
    }
  });
});

describe('PageHeader', () => {
  it('shows the title, description and actions', () => {
    render(
      <PageHeader
        title="Assets"
        description="Every asset in the register"
        actions={<button type="button">New asset</button>}
      />,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Assets' })).toBeTruthy();
    expect(screen.getByText('Every asset in the register')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'New asset' })).toBeTruthy();
  });

  it('shows only the title when nothing else is given', () => {
    render(<PageHeader title="Assets" />);

    const header = screen.getByRole('banner');
    expect(header.textContent).toBe('Assets');
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('Card', () => {
  it('shows a title and description above its content', () => {
    render(
      <Card title="Warranty" description="Coverage for this asset">
        <p>Card body</p>
      </Card>,
    );

    expect(screen.getByRole('heading', { level: 2, name: 'Warranty' })).toBeTruthy();
    expect(screen.getByText('Coverage for this asset')).toBeTruthy();
    expect(screen.getByText('Card body')).toBeTruthy();
  });

  it('shows a description without a title', () => {
    render(
      <Card description="Coverage for this asset">
        <p>Card body</p>
      </Card>,
    );

    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.getByText('Coverage for this asset')).toBeTruthy();
  });

  it('shows only its content when untitled', () => {
    render(
      <Card>
        <p>Card body</p>
      </Card>,
    );

    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.getByText('Card body').closest('section')?.textContent).toBe('Card body');
  });
});

describe('Text, Heading, DetailList and CenteredPanel', () => {
  it('render their content', () => {
    render(
      <CenteredPanel>
        <Heading>Sign in</Heading>
        <Text>Plain text</Text>
        <Text muted>Muted text</Text>
        <DetailList
          items={[
            { label: 'Asset tag', value: 'AST-0001' },
            { label: 'Status', value: 'Available' },
          ]}
        />
      </CenteredPanel>,
    );

    expect(screen.getByRole('main')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Sign in' })).toBeTruthy();
    expect(screen.getByText('Plain text')).toBeTruthy();
    expect(screen.getByText('Muted text')).toBeTruthy();
    expect(screen.getByText('Asset tag').nextElementSibling?.textContent).toBe('AST-0001');
    expect(screen.getByText('Status').nextElementSibling?.textContent).toBe('Available');
  });
});

describe('CenteredPanel tone', () => {
  it('is plain unless the brand colour is asked for', () => {
    render(<CenteredPanel>Plain</CenteredPanel>);
    expect(screen.getByRole('main').dataset.tone).toBe('plain');
    cleanup();

    render(<CenteredPanel tone="brand">Brand</CenteredPanel>);
    expect(screen.getByRole('main').dataset.tone).toBe('brand');
  });
});

describe('CenteredPanel theme button', () => {
  it('is on every sign-in style page', () => {
    render(<CenteredPanel>Sign in</CenteredPanel>);

    expect(screen.getByRole('button', { name: 'Theme' })).toBeTruthy();
  });
});
