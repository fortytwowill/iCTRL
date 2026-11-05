import { Center, Title, Text, Button } from "@mantine/core";
import { useNavigate } from "react-router-dom";

export default function Error() {
  const navigate = useNavigate();

  return (
    <Center h="100vh" style={{ flexDirection: 'column', gap: '1rem' }}>
      <Title order={1}>Something went wrong</Title>
      <Text c="dimmed">An unexpected error occurred.</Text>
      <Button onClick={() => navigate('/')}>Return Home</Button>
    </Center>
  );
}