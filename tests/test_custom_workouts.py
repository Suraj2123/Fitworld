"""Tests for custom exercise and workout creation and deletion."""

import unittest

from support import AppCase


class CustomWorkoutTest(AppCase):
    def custom_exercise(self, **changes):
        data = {
            "name": "My Push Up",
            "description": "A custom push up variation.",
            "muscle_group": "Chest",
            "equipment": "none",
        }
        data.update(changes)
        return self.write("exercises", data)

    def custom_workout(self, exercise_id, **changes):
        data = {
            "name": "My Custom Workout",
            "description": "A custom workout.",
            "intensity": 5,
            "estimated_minutes": 30,
            "category": "strength",
            "exercises": [
                {
                    "exercise_id": exercise_id,
                    "suggested_sets": 3,
                    "suggested_reps": 10,
                }
            ],
        }
        data.update(changes)
        return self.write("workouts/custom", data)

    def test_custom_exercise_is_created_and_discoverable(self):
        response = self.custom_exercise()
        self.assertEqual(response.status_code, 201)
        exercises = self.client.get("/api/exercises?q=My Push Up").json["exercises"]
        self.assertEqual(len(exercises), 1)
        self.assertEqual(exercises[0]["name"], "My Push Up")

    def test_custom_exercise_appears_alongside_catalog_exercises(self):
        self.custom_exercise()
        exercises = self.client.get("/api/exercises").json["exercises"]
        names = [e["name"] for e in exercises]
        self.assertIn("My Push Up", names)
        # catalog exercises still present
        self.assertTrue(any("Push" in name for name in names))

    def test_custom_exercise_invalid_input_is_rejected(self):
        for changes in (
            {"name": " "},
            {"name": "x" * 101},
            {"muscle_group": " "},
            {"equipment": " "},
        ):
            with self.subTest(changes=changes):
                self.assertEqual(self.custom_exercise(**changes).status_code, 422)

    def test_duplicate_custom_exercise_name_is_rejected(self):
        self.custom_exercise()
        self.assertEqual(self.custom_exercise().status_code, 422)

    def test_custom_workout_is_created(self):
        exercise_id = self.custom_exercise().json["exercise"]["id"]
        response = self.custom_workout(exercise_id)
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json["workout"]["name"], "My Custom Workout")

    def test_custom_workout_appears_in_catalog(self):
        exercise_id = self.custom_exercise().json["exercise"]["id"]
        self.custom_workout(exercise_id)
        workouts = self.client.get("/api/workouts").json["workouts"]
        names = [w["name"] for w in workouts]
        self.assertIn("My Custom Workout", names)

    def test_custom_workout_requires_at_least_one_exercise(self):
        exercise_id = self.custom_exercise().json["exercise"]["id"]
        response = self.custom_workout(exercise_id, exercises=[])
        self.assertEqual(response.status_code, 422)

    def test_custom_workout_rejects_invalid_exercise_entry(self):
        exercise_id = self.custom_exercise().json["exercise"]["id"]
        for changes in (
            {
                "exercises": [
                    {"exercise_id": exercise_id, "suggested_sets": 0, "suggested_reps": 10}
                ]
            },
            {"exercises": [{"exercise_id": exercise_id, "suggested_sets": 3}]},
            {"exercises": ["not a dict"]},
        ):
            with self.subTest(changes=changes):
                self.assertEqual(self.custom_workout(exercise_id, **changes).status_code, 422)

    def test_custom_workout_rejects_another_users_exercise(self):
        other = self.app.test_client()
        self.create_account(other, "other@example.com")
        other_exercise_id = self.write(
            "exercises",
            {
                "name": "Other Push Up",
                "description": "Belongs to other user.",
                "muscle_group": "Chest",
                "equipment": "none",
            },
            client=other,
        ).json["exercise"]["id"]
        response = self.custom_workout(other_exercise_id)
        self.assertEqual(response.status_code, 422)

    def test_custom_workout_deleted_successfully(self):
        exercise_id = self.custom_exercise().json["exercise"]["id"]
        workout_id = self.custom_workout(exercise_id).json["workout"]["id"]
        response = self.write(f"workouts/{workout_id}", method="DELETE")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json["deleted"])

    def test_cannot_delete_catalog_workout(self):
        response = self.write(f"workouts/{self.workout['id']}", method="DELETE")
        self.assertEqual(response.status_code, 404)

    def test_cannot_delete_another_users_workout(self):
        other = self.app.test_client()
        self.create_account(other, "other@example.com")
        exercise_id = self.custom_exercise().json["exercise"]["id"]
        workout_id = self.custom_workout(exercise_id).json["workout"]["id"]
        response = self.write(f"workouts/{workout_id}", method="DELETE", client=other)
        self.assertEqual(response.status_code, 404)

    def test_custom_exercises_are_private(self):
        self.custom_exercise()
        other = self.app.test_client()
        self.create_account(other, "other@example.com")
        exercises = other.get("/api/exercises").json["exercises"]
        names = [e["name"] for e in exercises]
        self.assertNotIn("My Push Up", names)


if __name__ == "__main__":
    unittest.main()
