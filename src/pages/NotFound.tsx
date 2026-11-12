import { useEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button, Center, Code, Group, Stack, Text, Title } from "@mantine/core";
import { AnimatedBrandMark } from "@/components/common/BrandMark";
import { BRAND_GRADIENT } from "@/theme";
import motionClasses from "@/components/ui/motion.module.css";

const NotFound = () => {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
  }, [location.pathname]);

  // react-router gives the first entry of a session the key "default". Any
  // other key means the visitor got here from inside the app, so there is a
  // page to go back to; on a cold URL "Go back" would leave the site.
  const canGoBack = location.key !== "default";

  return (
    <Center mih="100dvh" px="md" py="xl">
      <Stack align="center" gap="md" maw={420} ta="center" className={motionClasses.pageEnter}>
        <AnimatedBrandMark state="empty" size={88} />
        <Text ff="monospace" fz={56} fw={700} lh={1} variant="gradient" gradient={BRAND_GRADIENT}>
          404
        </Text>
        <Title order={1} size="h3">
          Page not found
        </Title>
        <Text c="dimmed">
          Nothing is stored at <Code style={{ wordBreak: "break-all" }}>{location.pathname}</Code>. The link
          may be out of date, or the page may have moved.
        </Text>
        <Group justify="center" gap="sm" mt="xs">
          {canGoBack && (
            <Button variant="default" size="md" onClick={() => navigate(-1)}>
              Go back
            </Button>
          )}
          <Button component={Link} to="/" size="md">
            Back to home
          </Button>
        </Group>
      </Stack>
    </Center>
  );
};

export default NotFound;
