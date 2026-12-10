'use client';

import { useMemo, useState } from 'react';
import {
  Box,
  Button,
  DialogBackdrop,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogPositioner,
  DialogRoot,
  DialogTitle,
  HStack,
  NativeSelect,
  Text,
} from '@chakra-ui/react';
import { zonedParts } from '@/lib/domain/leaderboard';
import type { YearInReview } from '@/lib/domain/year-in-review';
import { yearInReviewToMarkdown } from '@/lib/domain/year-in-review.markdown';

/** The sales ledger starts in 2026; earlier years have nothing to show. */
const FIRST_LEDGER_YEAR = 2026;

type View = 'md' | 'json';

function download(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function YearInReviewButton() {
  const currentYear = useMemo(() => zonedParts(new Date()).year, []);
  const years = useMemo(() => {
    const list: number[] = [];
    for (let y = currentYear; y >= Math.min(FIRST_LEDGER_YEAR, currentYear); y--) list.push(y);
    return list;
  }, [currentYear]);

  const [year, setYear] = useState(currentYear);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [review, setReview] = useState<YearInReview | null>(null);
  const [view, setView] = useState<View>('md');
  const [copied, setCopied] = useState(false);

  const markdown = useMemo(() => (review ? yearInReviewToMarkdown(review) : ''), [review]);
  const json = useMemo(() => (review ? JSON.stringify(review, null, 2) : ''), [review]);
  const content = view === 'md' ? markdown : json;

  const generate = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/analytics/year-in-review?year=${year}`);
      const body = await res.json().catch(() => null);
      if (!res.ok || !body) throw new Error(body?.error ?? 'Erreur de génération.');
      setReview(body);
      setView('md');
      setCopied(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur de génération.');
    } finally {
      setLoading(false);
    }
  };

  const copy = async () => {
    await navigator.clipboard.writeText(content);
    setCopied(true);
  };

  return (
    <>
      <HStack gap={3} justify="flex-end" mb={6}>
        {error ? <Text color="red.500">{error}</Text> : null}
        <NativeSelect.Root size="md" width="auto" disabled={loading}>
          <NativeSelect.Field
            aria-label="Année"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
          >
            {years.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </NativeSelect.Field>
          <NativeSelect.Indicator />
        </NativeSelect.Root>
        <Button onClick={generate} loading={loading} colorPalette="purple">
          🎉 Rétro de l&apos;année
        </Button>
      </HStack>

      <DialogRoot
        open={!!review}
        onOpenChange={(e) => { if (!e.open) setReview(null); }}
        placement="center"
        size="xl"
        scrollBehavior="inside"
      >
        <DialogBackdrop />
        <DialogPositioner>
          <DialogContent p={6}>
            <DialogHeader pb={2}>
              <DialogTitle fontSize="2xl" fontWeight="700">
                Rétro {review?.year}
              </DialogTitle>
            </DialogHeader>
            <DialogBody>
              <Text fontSize="sm" color="fg.muted" mb={3}>
                ⚠️ Contient les numéros d&apos;employés des champions. À ne partager qu&apos;en connaissance de cause.
              </Text>
              <HStack gap={2} mb={3}>
                <Button size="sm" variant={view === 'md' ? 'solid' : 'outline'} onClick={() => { setView('md'); setCopied(false); }}>
                  Markdown
                </Button>
                <Button size="sm" variant={view === 'json' ? 'solid' : 'outline'} onClick={() => { setView('json'); setCopied(false); }}>
                  JSON
                </Button>
              </HStack>
              <Box
                as="pre"
                p={4}
                borderRadius="md"
                bg="bg.muted"
                fontSize="sm"
                whiteSpace="pre-wrap"
                maxH="60vh"
                overflow="auto"
              >
                {content}
              </Box>
            </DialogBody>
            <DialogFooter pt={4} gap={2} flexWrap="wrap">
              <Button variant="outline" onClick={copy}>{copied ? 'Copié ✓' : 'Copier'}</Button>
              <Button variant="outline" onClick={() => download(`cantine-retro-${review?.year}.md`, markdown, 'text/markdown')}>
                Télécharger .md
              </Button>
              <Button variant="outline" onClick={() => download(`cantine-retro-${review?.year}.json`, json, 'application/json')}>
                Télécharger .json
              </Button>
              <Button onClick={() => setReview(null)}>Fermer</Button>
            </DialogFooter>
          </DialogContent>
        </DialogPositioner>
      </DialogRoot>
    </>
  );
}
