"use client";

import Link from "next/link";
import React from "react";
import { Cpu, BarChart, Download, SlidersHorizontal, CheckCircle, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { useLanguage } from "@/hooks/use-language";
import { Chatbot } from "@/components/chatbot";
import { FeatureRow } from "@/components/feature-row";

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
                <div className="inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold border-transparent bg-primary/10 text-primary">
                    <span className="flex h-2 w-2 rounded-full bg-primary mr-2"></span>
                    Earth Insights v2.0
                </div>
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
              <div className="rounded-lg border border-border bg-card p-4 shadow-sm">
                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2 rounded-md bg-muted h-48 flex items-center justify-center text-muted-foreground text-sm font-mono">
                    Map + NDVI overlay
                  </div>
                  <div className="space-y-3">
                    <div className="rounded-md border border-border p-3">
                      <p className="text-xs text-muted-foreground">NDVI</p>
                      <p className="text-lg font-mono font-semibold text-foreground">0.64</p>
                    </div>
                    <div className="rounded-md border border-border p-3">
                      <p className="text-xs text-muted-foreground">Change</p>
                      <p className="text-lg font-mono font-semibold text-primary">+4.2%</p>
                    </div>
                  </div>
                </div>
              </div>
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

            <div className="divide-y divide-border">
              <FeatureRow
                icon={SlidersHorizontal}
                title={t('landing.features.coordinateInput')}
                description={t('landing.features.coordinateInputDesc')}
                align="left"
              >
                <div className="h-40 flex items-center justify-center text-muted-foreground text-sm font-mono">lat/lon + polygon draw</div>
              </FeatureRow>
              <FeatureRow
                icon={Cpu}
                title={t('landing.features.metricComputation')}
                description={t('landing.features.metricComputationDesc')}
                align="right"
              >
                <div className="h-40 flex items-center justify-center text-muted-foreground text-sm font-mono">NDVI · NDWI · EVI</div>
              </FeatureRow>
              <FeatureRow
                icon={BarChart}
                title={t('landing.features.interactiveVisuals')}
                description={t('landing.features.interactiveVisualsDesc')}
                align="left"
              >
                <div className="h-40 flex items-center justify-center text-muted-foreground text-sm font-mono">time-series chart</div>
              </FeatureRow>
              <FeatureRow
                icon={Download}
                title={t('landing.features.exportEasily')}
                description={t('landing.features.exportEasilyDesc')}
                align="right"
              >
                <div className="h-40 flex items-center justify-center text-muted-foreground text-sm font-mono">CSV · GeoJSON</div>
              </FeatureRow>
            </div>
          </div>
        </section>

        {/* ABOUT / WHY US SECTION */}
        <section id="about" className="w-full py-16 md:py-24 lg:py-32 bg-muted/30 border-t">
            <div className="container px-4 md:px-6">
                 <div className="grid gap-12 lg:grid-cols-2 items-center max-w-6xl mx-auto">
                    <div className="space-y-6">
                        <div className="inline-block rounded-lg bg-background border px-3 py-1 text-sm font-medium">
                            {t('landing.whyUs.tag')}
                        </div>
                        <h2 className="text-3xl font-bold tracking-tight sm:text-4xl md:text-5xl">
                            {t('landing.whyUs.title')}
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
                                    { text: t('landing.whyUs.point2') },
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
                    </div>
                 </div>
            </div>
        </section>
        
        {/* CTA SECTION */}
        <section className="w-full py-16 md:py-24 bg-background border-t">
             <div className="container px-4 md:px-6 text-center max-w-3xl mx-auto">
                <h2 className="text-3xl font-bold tracking-tight sm:text-4xl mb-4">Turn a coordinate into an analysis in minutes</h2>
                <p className="text-lg text-muted-foreground mb-8">Draw a boundary or drop a pin — get NDVI, land-cover, and change detection back instantly.</p>
                <Button asChild size="lg" className="px-8">
                    <Link href="/dashboard">Go to Dashboard <ArrowRight className="ml-2 h-4 w-4" /></Link>
                </Button>
             </div>
        </section>

      </main>
      <Footer />
      <Chatbot />
    </div>
  );
}
