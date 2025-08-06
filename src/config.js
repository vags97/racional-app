
export const firebaseConfig = {
	apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
	authDomain: "racional-exam.firebaseapp.com",
	databaseURL: "<https://racional-exam.firebaseio.com>",
	projectId: "racional-exam",
	storageBucket: "racional-exam.appspot.com",
	messagingSenderId: "669314004725",
	appId: import.meta.env.VITE_FIREBASE_APP_ID
};

export const bancoCentral = {
	user: import.meta.env.VITE_BC_USER,
	pass: import.meta.env.VITE_BC_PASS
}
