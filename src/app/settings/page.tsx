'use client';

import { Header } from '@/components/header';
import { Footer } from '@/components/footer';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ThemeToggle } from '@/components/theme-toggle';
import { useLanguage } from '@/hooks/use-language';
import { ProfileForm } from '@/components/profile-form';
import { AccountForm } from '@/components/account-form';

export default function SettingsPage() {
  const { t } = useLanguage();
  return (
    <div className="flex flex-col min-h-screen">
      <Header />
      <main className="flex-1 p-4 md:p-6">
        <div className="max-w-2xl mx-auto space-y-6">
          <Tabs defaultValue="account">
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="account">Account</TabsTrigger>
              <TabsTrigger value="profile">Farm profile</TabsTrigger>
              <TabsTrigger value="preferences">{t('settings.title')}</TabsTrigger>
            </TabsList>

            <TabsContent value="account" className="mt-6">
              <Card>
                <CardHeader>
                  <CardTitle>Account details</CardTitle>
                  <CardDescription>Update your name, photo, email, and password.</CardDescription>
                </CardHeader>
                <CardContent>
                  <AccountForm />
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="profile" className="mt-6">
              <Card>
                <CardHeader>
                  <CardTitle>Your farm profile</CardTitle>
                  <CardDescription>
                    This is the same information you provided during onboarding. Update it any time.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <ProfileForm />
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="preferences" className="mt-6">
              <Card>
                <CardHeader>
                  <CardTitle>{t('settings.title')}</CardTitle>
                  <CardDescription>{t('settings.description')}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="dark-mode">{t('settings.darkMode')}</Label>
                    <ThemeToggle />
                  </div>

                  <div className="space-y-2 pt-6">
                    <h3 className="text-lg font-semibold">{t('settings.about.title')}</h3>
                    <p className="text-sm text-muted-foreground">
                      <strong>{t('header.title')}</strong>
                    </p>
                    <p className="text-xs text-muted-foreground whitespace-nowrap">
                      {t('footer.copyright')}
                    </p>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>
      </main>
      <Footer />
    </div>
  );
}
