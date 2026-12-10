import type { ReactNode } from 'react';
import { ButtonLink, CenteredPanel, Heading, Stack, Text } from '@/design-system';

export default function NotFound(): ReactNode {
  return (
    <CenteredPanel>
      <Stack>
        <Heading>Page not found</Heading>
        <Text muted>The page or record does not exist, or the link is out of date.</Text>
        <ButtonLink href="/">Go to the dashboard</ButtonLink>
      </Stack>
    </CenteredPanel>
  );
}
