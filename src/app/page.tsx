'use client';

import Link from 'next/link';
import React from 'react';
import { Cpu, BarChart, Download, SlidersHorizontal, CheckCircle, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Header } from '@/components/header';
import { Footer } from '@/components/footer';
import { useLanguage } from '@/hooks/use-language';
import { Chatbot } from '@/components/chatbot';
import { ExampleAnalysis } from '@/components/example-analysis';

const FEATURES = [
  { key: 'coordinateInput', Icon: SlidersHorizontal },
  { key: 'metricComputation', Icon: Cpu },
  { key: 'interactiveVisuals', Icon: BarChart },
  { key: 'exportEasily', Icon: Download },
];

export default function LandingPage() {
  const { t } = useLanguage();

  return (
    <div className="flex flex-col min-h-screen bg-background overflow-x-hidden w-full">
      <Header />
      <main className="flex-1">
        {/* HERO SECTION */}
        <section className="relative w-full py-16 md:py-24 lg:py-28 bg-background border-b">
          <div className="container px-4 md:px-6 grid gap-12 lg:grid-cols-2 items-center">
            <div className="space-y-6">
              <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl text-foreground">
                {t('landing.hero.title')}
              </h1>
              <p className="max-w-[600px] text-lg text-muted-foreground leading-relaxed">
                {t('landing.hero.subtitle')}
              </p>
              <div className="flex flex-col sm:flex-row gap-4">
                <Button asChild size="lg" className="px-8 text-base">
                  <Link href="/dashboard">
                    {t('landing.hero.getStarted')} <ArrowRight className="ml-2 h-4 w-4" />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline" className="px-8 text-base">
                  <Link href="#features">Learn More</Link>
                </Button>
              </div>
            </div>
            <ExampleAnalysis />
          </div>
        </section>

        {/* FEATURES SECTION */}
        <section id="features" className="w-full py-16 md:py-24 bg-background border-t">
          <div className="container px-4 md:px-6">
            <div className="max-w-2xl mb-4">
              <div className="inline-block rounded-lg bg-muted px-3 py-1 text-sm font-medium mb-4">
                {t('landing.features.keyFeatures')}
              </div>
              <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
                {t('landing.features.title')}
              </h2>
              <p className="mt-4 text-muted-foreground md:text-lg">
                {t('landing.features.subtitle')}
              </p>
            </div>

            <div className="mt-10 grid gap-x-12 gap-y-10 sm:grid-cols-2">
              {FEATURES.map(({ key, Icon }) => (
                <div key={key} className="space-y-3 border-t pt-6">
                  <Icon className="h-5 w-5 text-primary" aria-hidden />
                  <h3 className="text-xl font-semibold tracking-tight">
                    {t(`landing.features.${key}`)}
                  </h3>
                  <p className="text-muted-foreground leading-relaxed">
                    {t(`landing.features.${key}Desc`)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ABOUT / WHY US SECTION */}
        <section id="about" className="w-full py-16 md:py-24 lg:py-32 bg-muted/30 border-t">
          <div className="container px-4 md:px-6">
            <div className="grid gap-12 lg:grid-cols-2 items-center max-w-6xl mx-auto">
              <div className="space-y-6">
                <h2 className="text-3xl font-bold tracking-tight sm:text-4xl md:text-5xl">
                  {t('landing.whyUs.tag')}
                </h2>
                <p className="text-lg text-muted-foreground leading-relaxed">
                  {t('landing.whyUs.subtitle')}
                </p>
              </div>

              <div className="space-y-6">
                <div className="bg-background border rounded-xl p-8 shadow-sm hover:border-primary/50 transition-colors">
                  <ul className="grid grid-cols-1 gap-6">
                    {[
                      { text: t('landing.whyUs.point1') },
                      { text: t('landing.whyUs.point3') },
                      { text: t('landing.whyUs.point4') },
                    ].map((point, i) => (
                      <li key={i} className="flex items-start">
                        <CheckCircle className="h-6 w-6 mr-4 text-primary flex-shrink-0 mt-0.5" />
                        <span className="text-foreground font-medium">{point.text}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-3 gap-4 pt-4">
                  <div className="flex flex-col space-y-1">
                    <span className="text-3xl font-bold text-primary">3</span>
                    <span className="text-sm text-muted-foreground font-medium">
                      Satellite programmes
                    </span>
                  </div>
                  <div className="flex flex-col space-y-1">
                    <span className="text-3xl font-bold text-primary">10 m</span>
                    <span className="text-sm text-muted-foreground font-medium">
                      Finest pixel size
                    </span>
                  </div>
                  <div className="flex flex-col space-y-1">
                    <span className="text-3xl font-bold text-primary">Global</span>
                    <span className="text-sm text-muted-foreground font-medium">Coverage</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* CTA SECTION */}
        <section className="w-full py-16 md:py-24 bg-background border-t">
          <div className="container px-4 md:px-6 text-center max-w-3xl mx-auto">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl mb-4">
              See what changed at your location
            </h2>
            <p className="text-lg text-muted-foreground mb-8">
              Draw a boundary or drop a pin. You get vegetation, land cover and change over time,
              measured from satellite images.
            </p>
            <Button asChild size="lg" className="px-8">
              <Link href="/dashboard">
                Go to Dashboard <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          </div>
        </section>
      </main>
      <Footer />
      <Chatbot />
    </div>
  );
}
