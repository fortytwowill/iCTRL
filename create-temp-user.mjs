import { auth } from './server/src/auth/index.ts';

const email = 'temp@ictl.dev';
const password = 'TempPass123!';

async function main() {
  try {
    const user = await auth.api.signUpEmail({
      body: {
        email,
        password,
        name: 'Temporary User'
      }
    });
    console.log('✅ User created successfully');
    console.log('Email:', email);
    console.log('Password:', password);
  } catch (error) {
    if (error.message?.includes('already exists') || error.status === 409) {
      console.log('ℹ️ User already exists. Use these credentials:');
      console.log('Email:', email);
      console.log('Password:', password);
    } else {
      console.error('❌ Error creating user:', error.message || error);
    }
  }
}

main();