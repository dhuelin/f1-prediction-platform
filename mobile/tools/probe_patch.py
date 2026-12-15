import re
p='src/navigation/RootNavigator.tsx'
s=open(p).read()
a="{accessToken ? <AppNavigator /> : <AuthNavigator />}"
assert a in s
s=s.replace(a,"{<AppNavigator />}")
open(p,'w').write(s)
p='src/notifications/push.ts'
s=open(p).read()
a="      HomeTab: {"
assert a in s
s=s.replace(a,"      Profile: { screens: { ProfileHome: 'profile' } },\n"+a,1)
open(p,'w').write(s)
# rerun
